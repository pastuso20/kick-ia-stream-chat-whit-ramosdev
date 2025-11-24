import React, { useEffect, useState } from 'react';

const ICONS = ['🔥', '🚀', '💎', '👑', '💜', '💚', '⚡', '🎮'];

interface Particle {
  id: number;
  icon: string;
  left: number;
  duration: number;
  delay: number;
  size: number;
}

export const FloatingParticles: React.FC = () => {
  const [particles, setParticles] = useState<Particle[]>([]);

  useEffect(() => {
    // Generate initial particles
    const newParticles = Array.from({ length: 15 }).map((_, i) => ({
      id: i,
      icon: ICONS[Math.floor(Math.random() * ICONS.length)],
      left: Math.random() * 100, // percentage
      duration: 10 + Math.random() * 20, // seconds
      delay: Math.random() * -20, // start at different times
      size: 1 + Math.random() * 1.5 // rem
    }));
    setParticles(newParticles);
  }, []);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
      {particles.map((p) => (
        <div
          key={p.id}
          className="absolute bottom-0 animate-float-up opacity-0"
          style={{
            left: `${p.left}%`,
            fontSize: `${p.size}rem`,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            textShadow: '0 0 10px rgba(255,255,255,0.3)'
          }}
        >
          {p.icon}
        </div>
      ))}
    </div>
  );
};