import React from 'react';

interface VisualizerProps {
  isActive: boolean;
  color: 'blue' | 'purple';
  volume: number; // 0 to 1
}

export const Visualizer: React.FC<VisualizerProps> = ({ isActive, color, volume }) => {
  // Enhanced dynamic scaling physics
  // Base idle pulse is small, active volume adds significant scale
  const baseScale = isActive ? 1 : 0.8;
  const volumeBoost = Math.max(0, volume * 1.5); // Amplify volume effect
  const totalScale = baseScale + volumeBoost;
  
  // Dynamic glow intensity
  const glowOpacity = 0.4 + (volume * 0.6);
  const coreBrightness = 1 + (volume * 2);

  // Color logic
  const mainColor = color === 'blue' ? 'cyan' : 'fuchsia';
  const secondaryColor = color === 'blue' ? 'blue' : 'violet';

  return (
    <div className="relative flex items-center justify-center w-96 h-96 scene-3d">
      
      {/* Container that handles the overall scaling based on volume */}
      <div 
        className="relative w-64 h-64 preserve-3d transition-transform duration-100 ease-out"
        style={{ transform: `scale(${totalScale})` }}
      >
        
        {/* CORE SPHERE (The Energy Source) */}
        <div className="absolute inset-0 flex items-center justify-center preserve-3d">
          <div 
            className={`w-32 h-32 rounded-full bg-gradient-to-tr from-${secondaryColor}-600 via-${mainColor}-400 to-white blur-md transition-all duration-75`}
            style={{ 
              boxShadow: `0 0 ${40 + (volume * 100)}px ${color === 'blue' ? 'cyan' : '#d946ef'}`,
              opacity: isActive ? 1 : 0.5,
              filter: `brightness(${coreBrightness})`
            }}
          ></div>
          {/* Inner Core Highlight */}
          <div className="absolute w-20 h-20 bg-white rounded-full mix-blend-overlay blur-sm"></div>
        </div>

        {/* ORBITAL RING 1 (X-Axis) */}
        <div className="absolute inset-0 animate-spin-3d preserve-3d opacity-80">
          <div 
            className={`absolute inset-0 rounded-full border-[1px] border-${mainColor}-400 border-opacity-60`}
            style={{ transform: 'rotateX(70deg)' }}
          ></div>
           {/* Particle on ring */}
           <div 
            className={`absolute top-0 left-1/2 w-3 h-3 bg-white rounded-full shadow-[0_0_10px_white]`}
            style={{ transform: 'translateX(-50%) rotateX(70deg)' }}
           ></div>
        </div>

        {/* ORBITAL RING 2 (Y-Axis) */}
        <div className="absolute inset-0 animate-reverse-spin preserve-3d opacity-70">
          <div 
            className={`absolute inset-0 rounded-full border-[1px] border-${secondaryColor}-400 border-opacity-50`}
            style={{ transform: 'rotateY(60deg)' }}
          ></div>
        </div>

        {/* ORBITAL RING 3 (Dynamic Z-Axis) */}
        <div className={`absolute inset-0 animate-spin-3d-fast preserve-3d ${isActive ? 'opacity-100' : 'opacity-30'}`}>
          <div 
            className={`absolute inset-0 rounded-full border-[2px] border-dashed border-${mainColor}-300`}
            style={{ transform: 'rotate3d(1, 1, 0, 45deg)' }}
          ></div>
        </div>

        {/* HOLOGRAPHIC SHIELD (Outer Shell) */}
        <div 
          className={`absolute -inset-4 rounded-full border border-${mainColor}-500 opacity-20 animate-pulse`}
          style={{ 
            background: `radial-gradient(circle, transparent 50%, rgba(${color === 'blue' ? '0,255,255' : '255,0,255'}, 0.1) 100%)`,
            transform: 'scale(1.1)' 
          }}
        ></div>

        {/* FLOATING DATA PARTICLES (Decorative) */}
        {isActive && (
          <>
            <div className="absolute top-0 right-0 w-2 h-2 bg-white rounded-full animate-ping" style={{ animationDuration: '2s' }}></div>
            <div className="absolute bottom-10 left-0 w-1.5 h-1.5 bg-white rounded-full animate-ping" style={{ animationDuration: '1.5s', animationDelay: '0.5s' }}></div>
            <div className="absolute top-1/2 -right-8 w-1 h-1 bg-${mainColor}-400 rounded-full animate-ping" style={{ animationDuration: '1s' }}></div>
          </>
        )}
      </div>

      {/* Ground Reflection/Glow */}
      <div 
        className={`absolute -bottom-20 w-40 h-10 bg-${mainColor}-500 blur-3xl opacity-30 transition-all duration-100`}
        style={{ transform: `scale(${1 + volume})` }}
      ></div>

    </div>
  );
};