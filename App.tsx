import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Mic, MicOff, Zap, StopCircle, Terminal } from 'lucide-react';
import { Visualizer } from './components/Visualizer';
import { FloatingParticles } from './components/FloatingParticles';
import { ConnectionState } from './types';
import { GeminiLiveService, ServiceCallbacks } from './services/GeminiLiveService';

const MODEL_NAME = 'gemini-2.5-flash-native-audio-preview-09-2025';

interface ChatMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
  isComplete: boolean;
}

export default function App() {
  // UI State
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [streamerName, setStreamerName] = useState('Streamer');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioVolume, setAudioVolume] = useState(0);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);

  // Service Reference
  const serviceRef = useRef<GeminiLiveService | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Scroll Chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);

  // Cleanup on Unmount
  useEffect(() => {
    return () => {
      serviceRef.current?.disconnect();
    };
  }, []);

  // Initialize Service
  const initService = () => {
    if (!process.env.API_KEY) {
      setErrorMsg("Falta la API Key.");
      return;
    }

    const callbacks: ServiceCallbacks = {
      onConnectionStateChange: (state) => {
        // Map string state to Enum
        const enumState = ConnectionState[state as keyof typeof ConnectionState];
        setConnectionState(enumState);
      },
      onError: (msg) => setErrorMsg(msg),
      onVolumeChange: (vol) => setAudioVolume(vol),
      onTranscript: (role, text, isComplete) => {
         updateChat(role, text, isComplete);
      }
    };

    serviceRef.current = new GeminiLiveService(process.env.API_KEY, MODEL_NAME, callbacks);
  };

  const updateChat = (role: 'user' | 'ai', text: string, isComplete: boolean) => {
    setChatHistory(prev => {
      const lastMsg = prev[prev.length - 1];
      
      // Complete signal
      if (isComplete) {
         if (lastMsg && lastMsg.role === role && !lastMsg.isComplete) {
            const newHistory = [...prev];
            newHistory[newHistory.length - 1] = { ...lastMsg, isComplete: true, text: text ? lastMsg.text + text : lastMsg.text };
            return newHistory;
         }
         return prev;
      }

      // Append text
      if (lastMsg && lastMsg.role === role && !lastMsg.isComplete) {
        const newHistory = [...prev];
        newHistory[newHistory.length - 1] = {
          ...lastMsg,
          text: lastMsg.text + text // Append chunk
        };
        return newHistory;
      }
      
      // New Message
      if (!text.trim()) return prev;
      return [...prev, {
        id: Date.now().toString() + Math.random(),
        role,
        text,
        isComplete: false
      }];
    });
  };

  const startSession = async () => {
    setErrorMsg(null);
    setChatHistory([]);
    
    if (!serviceRef.current) {
      initService();
    }

    if (serviceRef.current) {
      await serviceRef.current.connect(streamerName);
    }
  };

  const stopSession = () => {
    serviceRef.current?.disconnect();
  };

  const toggleMic = () => {
    const newState = !isMicMuted;
    setIsMicMuted(newState);
    serviceRef.current?.setMute(newState);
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
        <div className="hidden md:flex flex-col w-[35%] h-full border-r border-white/5 bg-black/20 backdrop-blur-sm relative transition-all duration-300">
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
                <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
                   <span className={`text-[10px] uppercase mb-1 font-bold tracking-wider ${msg.role === 'user' ? 'text-green-600' : 'text-purple-500'}`}>
                     {msg.role === 'user' ? 'USER_INPUT' : 'AI_CORE'}
                   </span>
                   <div className={`relative max-w-[90%] p-3 rounded-lg border ${msg.role === 'user' ? 'bg-green-950/20 border-green-500/20 text-green-100' : 'bg-purple-950/20 border-purple-500/20 text-purple-100'}`}>
                      <p className="leading-relaxed whitespace-pre-wrap">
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