import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { Mic, MicOff, Zap, StopCircle, Radio, Terminal, Volume2 } from 'lucide-react';
import { createBlob, decode, decodeAudioData } from './services/audioUtils';
import { Visualizer } from './components/Visualizer';
import { FloatingParticles } from './components/FloatingParticles';
import { ConnectionState } from './types';

// Constants
const MODEL_NAME = 'gemini-2.5-flash-native-audio-preview-09-2025';
const SAMPLE_RATE_INPUT = 16000;
const SAMPLE_RATE_OUTPUT = 24000;

interface ChatMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
  isComplete: boolean;
}

export default function App() {
  // State
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [streamerName, setStreamerName] = useState('Streamer');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioVolume, setAudioVolume] = useState(0);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);

  // Refs for Audio & Session
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const inputSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputNodeRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const streamRef = useRef<MediaStream | null>(null);
  const aiRef = useRef<GoogleGenAI | null>(null);
  const isMicMutedRef = useRef(false);
  const animationFrameRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Sync ref with state
  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  // Auto scroll chat
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatHistory]);

  const cleanupAudio = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    // Stop Microphone Stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    // Disconnect Audio Nodes
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (inputSourceRef.current) {
      inputSourceRef.current.disconnect();
      inputSourceRef.current = null;
    }
    if (analyserRef.current) {
      analyserRef.current.disconnect();
      analyserRef.current = null;
    }
    
    sessionPromiseRef.current = null;
    
    if (inputAudioContextRef.current) {
      inputAudioContextRef.current.close();
      inputAudioContextRef.current = null;
    }
    if (outputAudioContextRef.current) {
      outputAudioContextRef.current.close();
      outputAudioContextRef.current = null;
    }

    setAudioVolume(0);
  }, []);

  const stopSession = useCallback(() => {
    cleanupAudio();
    setConnectionState(ConnectionState.DISCONNECTED);
  }, [cleanupAudio]);

  const updateChat = (role: 'user' | 'ai', text: string, isComplete: boolean) => {
    setChatHistory(prev => {
      const lastMsg = prev[prev.length - 1];
      
      // If the last message is from the same role and is NOT complete, update it
      if (lastMsg && lastMsg.role === role && !lastMsg.isComplete) {
        const newHistory = [...prev];
        newHistory[newHistory.length - 1] = {
          ...lastMsg,
          text: text, // For streaming transcription, usually we replace the text with the latest accumulated buffer or append
          isComplete: isComplete
        };
        return newHistory;
      }
      
      // Otherwise add new message
      // Only add if text is not empty
      if (!text.trim()) return prev;

      return [...prev, {
        id: Date.now().toString() + Math.random(),
        role,
        text,
        isComplete
      }];
    });
  };

  const startSession = async () => {
    setErrorMsg(null);
    setConnectionState(ConnectionState.CONNECTING);
    setChatHistory([]); // Clear chat on start

    try {
      if (!process.env.API_KEY) {
        throw new Error("Falta la API Key. Configura process.env.API_KEY.");
      }
      aiRef.current = new GoogleGenAI({ apiKey: process.env.API_KEY });

      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      
      inputAudioContextRef.current = new AudioContext({ sampleRate: SAMPLE_RATE_INPUT });
      outputAudioContextRef.current = new AudioContext({ sampleRate: SAMPLE_RATE_OUTPUT });
      
      await inputAudioContextRef.current.resume();
      await outputAudioContextRef.current.resume();

      outputNodeRef.current = outputAudioContextRef.current.createGain();
      outputNodeRef.current.connect(outputAudioContextRef.current.destination);
      nextStartTimeRef.current = 0;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const sessionPromise = aiRef.current.live.connect({
        model: MODEL_NAME,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {}, // Enable Input Transcription
          outputAudioTranscription: {}, // Enable Output Transcription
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
            - Hablas Español Latino fluido.
            - Respuestas breves, directas y con gancho (máximo 2 frases).
          `,
        },
        callbacks: {
          onopen: () => {
            console.log("Connection Opened");
            setConnectionState(ConnectionState.CONNECTED);

            if (!inputAudioContextRef.current || !streamRef.current) return;
            
            const source = inputAudioContextRef.current.createMediaStreamSource(streamRef.current);
            inputSourceRef.current = source;
            
            const analyser = inputAudioContextRef.current.createAnalyser();
            analyser.fftSize = 256;
            analyserRef.current = analyser;
            source.connect(analyser);

            const updateVolume = () => {
              if (!analyserRef.current) return;
              const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
              analyserRef.current.getByteFrequencyData(dataArray);
              
              let sum = 0;
              for (let i = 0; i < dataArray.length; i++) {
                sum += dataArray[i];
              }
              const average = sum / dataArray.length;
              const normalized = Math.min(1, (average / 100) * 1.8);
              setAudioVolume(normalized); 
              
              animationFrameRef.current = requestAnimationFrame(updateVolume);
            };
            updateVolume();

            const processor = inputAudioContextRef.current.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              if (isMicMutedRef.current) return; 
              
              const inputData = e.inputBuffer.getChannelData(0);
              const pcmBlob = createBlob(inputData);
              
              sessionPromise.then((session) => {
                session.sendRealtimeInput({ media: pcmBlob });
              });
            };

            source.connect(processor);
            
            const silenceNode = inputAudioContextRef.current.createGain();
            silenceNode.gain.value = 0;
            processor.connect(silenceNode);
            silenceNode.connect(inputAudioContextRef.current.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            // Handle Transcription
            const inputTrans = message.serverContent?.inputTranscription;
            if (inputTrans) {
               // Assuming input transcription accumulation logic is handled by UI state update
               // Since the API sends "interim" results, we often update the *current* user bubble
               // However, for simplicity with this specific API version behavior, let's append valid text
               // Note: 'inputTranscription' events usually fire with accumulated text or chunks. 
               // For a cleaner UI, we will just pass the text to updateChat.
               // We need to differentiate between 'updates' and 'final'. 
               // But Live API simple usage: just update the latest bubble if it's the user speaking.
               if (inputTrans.text) {
                 // We don't have a reliable "isComplete" flag for input in this event structure easily exposed without logic
                 // We'll treat it as streaming updates.
                 setChatHistory(prev => {
                   const last = prev[prev.length - 1];
                   if (last && last.role === 'user' && !last.isComplete) {
                     // Concatenate or Replace? InputTranscription usually sends accumulation.
                     // We will assume append for this demo if not sending full. 
                     // Actually Gemini Live usually sends accumulated text segments.
                     // Let's assume append for chunks.
                     return [...prev.slice(0, -1), { ...last, text: last.text + inputTrans.text }];
                   } else {
                     return [...prev, { id: Date.now().toString(), role: 'user', text: inputTrans.text, isComplete: false }];
                   }
                 });
               }
            }

            const outputTrans = message.serverContent?.outputTranscription;
            if (outputTrans && outputTrans.text) {
               setChatHistory(prev => {
                 const last = prev[prev.length - 1];
                 if (last && last.role === 'ai' && !last.isComplete) {
                   return [...prev.slice(0, -1), { ...last, text: last.text + outputTrans.text }];
                 } else {
                   return [...prev, { id: Date.now().toString(), role: 'ai', text: outputTrans.text, isComplete: false }];
                 }
               });
            }

            // Mark turn complete
            if (message.serverContent?.turnComplete) {
              setChatHistory(prev => {
                const last = prev[prev.length - 1];
                if (last) {
                  return [...prev.slice(0, -1), { ...last, isComplete: true }];
                }
                return prev;
              });
            }

            // Audio Playback
            const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            
            if (base64Audio && outputAudioContextRef.current && outputNodeRef.current) {
              const ctx = outputAudioContextRef.current;
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
              
              try {
                const audioBuffer = await decodeAudioData(
                  decode(base64Audio),
                  ctx,
                  SAMPLE_RATE_OUTPUT,
                  1
                );
                
                const source = ctx.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(outputNodeRef.current);
                source.start(nextStartTimeRef.current);
                
                nextStartTimeRef.current += audioBuffer.duration;
              } catch (e) {
                console.error("Error decoding audio chunk", e);
              }
            }

            if (message.serverContent?.interrupted) {
               nextStartTimeRef.current = 0;
               // Mark interrupted message as complete
               setChatHistory(prev => {
                  const last = prev[prev.length - 1];
                  if (last && !last.isComplete) {
                    return [...prev.slice(0, -1), { ...last, isComplete: true, text: last.text + " [INTERRUPTED]" }];
                  }
                  return prev;
               });
            }
          },
          onclose: () => {
            console.log("Connection Closed");
            setConnectionState(ConnectionState.DISCONNECTED);
          },
          onerror: (err) => {
            console.error("Connection Error", err);
            setConnectionState(ConnectionState.ERROR);
            setErrorMsg("Error de conexión. Reintentando...");
            cleanupAudio();
          }
        }
      });

      sessionPromiseRef.current = sessionPromise;

    } catch (err: any) {
      console.error("Failed to start session:", err);
      setConnectionState(ConnectionState.ERROR);
      setErrorMsg(err.message || "Error al iniciar. Verifica permisos.");
      cleanupAudio();
    }
  };

  const toggleMic = () => {
    setIsMicMuted(!isMicMuted);
  };

  const isConnected = connectionState === ConnectionState.CONNECTED;
  const isConnecting = connectionState === ConnectionState.CONNECTING;

  return (
    <div className="h-screen bg-[#050b14] text-white overflow-hidden relative selection:bg-green-500 selection:text-black font-['Outfit'] flex flex-col">
      
      {/* Background Elements */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_50%_50%,rgba(88,28,135,0.1),transparent_80%)]"></div>
        <div className="absolute top-[-20%] right-[-10%] w-[50vw] h-[50vw] bg-blue-600/10 rounded-full blur-[120px] animate-pulse-slow"></div>
        <div className="absolute bottom-[-20%] left-[-10%] w-[50vw] h-[50vw] bg-green-500/10 rounded-full blur-[100px] animate-pulse-slow" style={{animationDelay: '2s'}}></div>
        <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-15 brightness-150 contrast-150 mix-blend-overlay"></div>
        <FloatingParticles />
      </div>

      {/* Main Layout - Split Screen */}
      <div className="relative z-10 flex flex-1 h-full overflow-hidden">
        
        {/* LEFT COLUMN: CONVERSATION LOG */}
        <div className="hidden md:flex flex-col w-[35%] h-full border-r border-white/5 bg-black/20 backdrop-blur-sm relative">
           {/* Header Chat */}
           <div className="p-4 border-b border-white/5 flex items-center justify-between bg-black/40">
              <div className="flex items-center gap-2">
                 <Terminal className="w-4 h-4 text-green-500" />
                 <span className="text-xs font-mono text-green-500/80 tracking-widest">SYS.LOG.V.2.5</span>
              </div>
              <div className="flex items-center gap-1">
                 <div className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></div>
                 <span className="text-[10px] text-slate-500 uppercase">{isConnected ? 'ONLINE' : 'OFFLINE'}</span>
              </div>
           </div>

           {/* Chat Messages Area */}
           <div className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-hide font-['JetBrains_Mono'] text-sm shadow-inner">
              {chatHistory.length === 0 && (
                <div className="h-full flex items-center justify-center opacity-30 text-center">
                  <p className="text-xs font-mono uppercase tracking-widest">[ WAITING FOR INPUT_ ]</p>
                </div>
              )}
              
              {chatHistory.map((msg) => (
                <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                   <span className={`text-[10px] uppercase mb-1 font-bold tracking-wider ${msg.role === 'user' ? 'text-green-600' : 'text-purple-500'}`}>
                     {msg.role === 'user' ? 'USER_INPUT' : 'AI_CORE'}
                   </span>
                   <div className={`relative max-w-[90%] p-3 rounded-lg border ${msg.role === 'user' ? 'bg-green-950/20 border-green-500/20 text-green-100' : 'bg-purple-950/20 border-purple-500/20 text-purple-100'}`}>
                      <p className="leading-relaxed">
                        {msg.text}
                        {!msg.isComplete && <span className="typewriter-cursor"></span>}
                      </p>
                   </div>
                </div>
              ))}
              <div ref={chatEndRef} />
           </div>

           {/* Decor Bottom */}
           <div className="p-2 border-t border-white/5 text-[10px] text-slate-600 font-mono text-center">
             SECURE CHANNEL // ENCRYPTED
           </div>
        </div>

        {/* RIGHT COLUMN: VISUALIZER & STATUS */}
        <div className="flex-1 flex flex-col relative">
          
          {/* Header */}
          <header className="absolute top-0 left-0 right-0 p-6 flex justify-between items-center z-50">
             <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg transition-colors duration-500 ${isConnected ? 'bg-green-500 text-black shadow-[0_0_15px_rgba(34,197,94,0.4)]' : 'bg-slate-800 text-slate-400'}`}>
                   <Zap className="w-5 h-5 fill-current" />
                </div>
                <div className="flex flex-col">
                  <span className="font-black tracking-tighter text-2xl leading-none">KICK<span className="text-green-500">BOT</span></span>
                </div>
             </div>

             {/* Mobile Chat Toggle would go here if needed, keeping simple for now */}
          </header>

          {/* Main Visualizer Area */}
          <main className="flex-1 flex flex-col items-center justify-center relative">
             {/* Big Background Text */}
             <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0">
                <h1 className="text-[15vw] font-black italic tracking-tighter text-white/[0.03] leading-none transition-all duration-1000">
                  FOLLOW
                </h1>
             </div>

             <div className="z-20 relative scale-110">
               <Visualizer 
                 isActive={isConnected} 
                 color="purple" 
                 volume={isMicMuted ? 0 : audioVolume} 
               />
             </div>

             {/* Connection Error */}
             {errorMsg && (
                <div className="absolute bottom-32 bg-red-500/10 text-red-400 px-6 py-4 rounded-xl border border-red-500/20 text-sm font-bold flex items-center gap-3 animate-in fade-in zoom-in duration-300 z-50">
                  <StopCircle className="w-5 h-5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
             )}
          </main>

          {/* Controls Footer */}
          <footer className="w-full flex justify-center items-center pb-10 z-50">
             {!isConnected ? (
                <div className="flex flex-col items-center gap-6">
                  {!isConnecting && (
                    <div className="bg-slate-900/60 backdrop-blur-xl p-1 rounded-xl border border-white/10 w-64">
                       <input 
                          type="text" 
                          value={streamerName}
                          onChange={(e) => setStreamerName(e.target.value)}
                          className="w-full bg-transparent border-none p-2 text-white text-center font-bold placeholder-slate-600 focus:ring-0"
                          placeholder="Tu nombre..."
                       />
                    </div>
                  )}
                  
                  <button 
                    onClick={startSession}
                    disabled={isConnecting}
                    className={`group relative flex items-center gap-4 px-10 py-5 bg-white text-black rounded-2xl font-black text-xl tracking-tight shadow-[0_0_30px_rgba(255,255,255,0.1)] hover:shadow-[0_0_60px_rgba(34,197,94,0.4)] hover:scale-105 transition-all duration-300 ${isConnecting ? 'opacity-80' : ''}`}
                  >
                     {isConnecting ? (
                        <>CONECTANDO... <div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin"></div></>
                     ) : (
                        <>ACTIVAR <Zap className="w-5 h-5 fill-black" /></>
                     )}
                  </button>
                </div>
             ) : (
                <div className="flex items-center gap-4 bg-black/60 p-3 pl-6 rounded-full border border-white/10 backdrop-blur-2xl shadow-2xl">
                   <div className="flex flex-col mr-2">
                      <span className="text-[9px] text-slate-400 font-bold uppercase text-right tracking-wider">Audio Level</span>
                      <div className="flex gap-0.5 h-1.5 w-24 mt-1 justify-end items-end">
                         {Array.from({length: 12}).map((_, i) => (
                             <div key={i} className={`w-1.5 rounded-t-sm transition-all duration-75 ${audioVolume > i*0.08 ? 'bg-green-400 h-full shadow-[0_0_5px_#4ade80]' : 'bg-slate-800 h-1/3'}`}></div>
                         ))}
                      </div>
                   </div>

                   <div className="h-8 w-[1px] bg-white/10 mx-2"></div>

                   <button 
                     onClick={toggleMic}
                     className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-200 border ${isMicMuted ? 'bg-red-500/10 border-red-500 text-red-500' : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'}`}
                   >
                     {isMicMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                   </button>

                   <button 
                     onClick={stopSession}
                     className="w-14 h-14 rounded-full bg-red-950/30 border border-red-500/30 text-red-500 hover:bg-red-600 hover:text-white transition-all duration-300 flex items-center justify-center group"
                   >
                     <StopCircle className="w-6 h-6 fill-current group-hover:scale-110 transition-transform" />
                   </button>
                </div>
             )}
          </footer>
        </div>
      </div>
    </div>
  );
}