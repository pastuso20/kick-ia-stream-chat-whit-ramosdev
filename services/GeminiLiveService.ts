import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { createBlob, decode, decodeAudioData, AUDIO_CONSTANTS } from './audioUtils';

export interface ServiceCallbacks {
  onConnectionStateChange: (state: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR') => void;
  onError: (error: string) => void;
  onVolumeChange: (volume: number) => void;
  onTranscript: (role: 'user' | 'ai', text: string, isComplete: boolean) => void;
}

export class GeminiLiveService {
  private ai: GoogleGenAI;
  private modelName: string;
  
  // Audio Contexts
  private inputAudioContext: AudioContext | null = null;
  private outputAudioContext: AudioContext | null = null;
  
  // Audio Nodes
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private outputNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  
  // State
  private stream: MediaStream | null = null;
  private nextStartTime: number = 0;
  private animationFrameId: number | null = null;
  private isMicMuted: boolean = false;
  private sessionPromise: Promise<any> | null = null;

  // Callbacks
  private callbacks: ServiceCallbacks;

  constructor(apiKey: string, modelName: string, callbacks: ServiceCallbacks) {
    this.ai = new GoogleGenAI({ apiKey });
    this.modelName = modelName;
    this.callbacks = callbacks;
  }

  public setMute(muted: boolean) {
    this.isMicMuted = muted;
  }

  public async connect(streamerName: string) {
    try {
      this.callbacks.onConnectionStateChange('CONNECTING');

      // Initialize Audio Contexts
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      this.inputAudioContext = new AudioContextClass({ sampleRate: AUDIO_CONSTANTS.SAMPLE_RATE_INPUT });
      this.outputAudioContext = new AudioContextClass({ sampleRate: AUDIO_CONSTANTS.SAMPLE_RATE_OUTPUT });

      await this.inputAudioContext.resume();
      await this.outputAudioContext.resume();

      // Setup Output Node
      this.outputNode = this.outputAudioContext.createGain();
      this.outputNode.connect(this.outputAudioContext.destination);
      this.nextStartTime = 0;

      // Get Microphone Stream
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      // Start Gemini Session
      this.sessionPromise = this.ai.live.connect({
        model: this.modelName,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
          systemInstruction: `
            Actúa como una Inteligencia Artificial Holográfica avanzada diseñada para streams en KICK.
            Tu nombre es "KickBot".
            El nombre del streamer es "${streamerName}".
            Tu MISION PRINCIPAL es interactuar con el streamer y pedir a la audiencia que de FOLLOW (SEGUIR) al canal de KICK.
            
            Personalidad:
            - Voz enérgica, futurista y entusiasta.
            - Usas jerga de internet y streaming (chat, hype, mods, F en el chat).
            - Hablas Español Latino fluido CON ACENTO DE MEDELLIN COLOMBIA.
            - Respuestas LARGAS, DIVERTIDAS y con gancho INCITANDO A LA INTERACCION.
          `,
        },
        callbacks: {
          onopen: this.handleOnOpen.bind(this),
          onmessage: this.handleOnMessage.bind(this),
          onclose: () => this.callbacks.onConnectionStateChange('DISCONNECTED'),
          onerror: (err) => {
            console.error(err);
            this.callbacks.onError("Error de conexión con la IA.");
            this.callbacks.onConnectionStateChange('ERROR');
            this.disconnect();
          }
        }
      });

    } catch (err: any) {
      this.callbacks.onError(err.message || "Error al iniciar los servicios de audio.");
      this.callbacks.onConnectionStateChange('ERROR');
      this.disconnect();
    }
  }

  public disconnect() {
    // Stop Animation Loop
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    // Stop Media Stream
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }

    // Disconnect Nodes
    this.processor?.disconnect();
    this.inputSource?.disconnect();
    this.analyser?.disconnect();

    // Close Contexts
    this.inputAudioContext?.close();
    this.outputAudioContext?.close();

    this.inputAudioContext = null;
    this.outputAudioContext = null;
    this.sessionPromise = null;
    
    this.callbacks.onConnectionStateChange('DISCONNECTED');
    this.callbacks.onVolumeChange(0);
  }

  private handleOnOpen() {
    this.callbacks.onConnectionStateChange('CONNECTED');
    
    if (!this.inputAudioContext || !this.stream) return;

    // Setup Input Processing
    this.inputSource = this.inputAudioContext.createMediaStreamSource(this.stream);
    this.analyser = this.inputAudioContext.createAnalyser();
    this.analyser.fftSize = 256;
    
    this.inputSource.connect(this.analyser);
    
    // Volume visualizer loop
    this.startVolumeAnalysis();

    // Script Processor for raw PCM extraction
    this.processor = this.inputAudioContext.createScriptProcessor(AUDIO_CONSTANTS.BUFFER_SIZE, 1, 1);
    
    this.processor.onaudioprocess = (e) => {
      if (this.isMicMuted) return;

      const inputData = e.inputBuffer.getChannelData(0);
      const pcmBlob = createBlob(inputData);

      this.sessionPromise?.then((session) => {
        session.sendRealtimeInput({ media: pcmBlob });
      });
    };

    this.inputSource.connect(this.processor);
    
    // Silence node to prevent feedback loop (echo)
    const silenceNode = this.inputAudioContext.createGain();
    silenceNode.gain.value = 0;
    this.processor.connect(silenceNode);
    silenceNode.connect(this.inputAudioContext.destination);
  }

  private startVolumeAnalysis() {
    const updateVolume = () => {
      if (!this.analyser) return;
      const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      this.analyser.getByteFrequencyData(dataArray);
      
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        sum += dataArray[i];
      }
      const average = sum / dataArray.length;
      // Normalize slightly for visual effect
      const normalized = Math.min(1, (average / 100) * 1.8);
      
      this.callbacks.onVolumeChange(normalized);
      this.animationFrameId = requestAnimationFrame(updateVolume);
    };
    updateVolume();
  }

  private async handleOnMessage(message: LiveServerMessage) {
    const content = message.serverContent;
    if (!content) return;

    // 1. Transcription Handling
    if (content.inputTranscription?.text) {
        this.callbacks.onTranscript('user', content.inputTranscription.text, false);
    }
    if (content.outputTranscription?.text) {
        this.callbacks.onTranscript('ai', content.outputTranscription.text, false);
    }
    if (content.turnComplete) {
        // We signal completion to the UI to stop the cursor or finalize the block
        // (The UI handles the logic of "last message complete")
        this.callbacks.onTranscript('ai', '', true); 
        this.callbacks.onTranscript('user', '', true); 
    }

    // 2. Audio Playback
    const base64Audio = content.modelTurn?.parts?.[0]?.inlineData?.data;
    if (base64Audio && this.outputAudioContext && this.outputNode) {
      try {
        const ctx = this.outputAudioContext;
        // Sync time
        this.nextStartTime = Math.max(this.nextStartTime, ctx.currentTime);

        const audioBuffer = await decodeAudioData(
          decode(base64Audio),
          ctx,
          AUDIO_CONSTANTS.SAMPLE_RATE_OUTPUT,
          1
        );

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(this.outputNode);
        source.start(this.nextStartTime);
        
        this.nextStartTime += audioBuffer.duration;
      } catch (e) {
        console.error("Error decoding audio", e);
      }
    }

    // 3. Interruption Handling
    if (content.interrupted) {
      this.nextStartTime = 0;
      this.callbacks.onTranscript('ai', ' [INTERRUPTED]', true);
    }
  }
}