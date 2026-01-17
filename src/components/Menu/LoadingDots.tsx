// ============================================
// LoadingDots - Wartet auf Backend Response
// Zeigt nur EINMAL "..." an (nicht mehrfach)
// ============================================

import React from 'react';
import './menu.css';

const LoadingDots: React.FC = () => {
  return (
    <span className="loading-dots">...</span>
  );
};

export default LoadingDots;
