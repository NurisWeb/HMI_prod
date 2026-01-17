// ============================================
// PruefplanListe - Zeigt alle verfügbaren Prüfpläne
// Mit Animationen für Einblenden
// ============================================

import React from 'react';
import type { Pruefplan } from '../../types/menu.types';
import './menu.css';

interface PruefplanListeProps {
  pruefplaene: Pruefplan[];
  onPlanAuswaehlen: (plan: Pruefplan) => void;
}

const PruefplanListe: React.FC<PruefplanListeProps> = ({
  pruefplaene,
  onPlanAuswaehlen,
}) => {
  return (
    <div className="pruefplan-liste animate-fade-in">
      {pruefplaene.map((plan, index) => {
        // Prüfen ob Plan einen Endpoint hat
        const hasEndpoint = plan.schritte[0]?.endpointUrl && plan.schritte[0].endpointUrl.length > 0;
        const isDisabled = !hasEndpoint;
        
        return (
          <div
            key={plan.id}
            className={`pruefplan-liste-item ${isDisabled ? 'disabled' : ''}`}
            onClick={() => !isDisabled && onPlanAuswaehlen(plan)}
            style={{ 
              animationDelay: `${index * 60}ms`,
              opacity: isDisabled ? 0.4 : 1,
              cursor: isDisabled ? 'not-allowed' : 'pointer',
            }}
            title={isDisabled ? 'Kein Backend-Endpoint verfügbar' : ''}
          >
            <div className="pruefplan-liste-info">
              <div className="pruefplan-liste-name">{plan.name}</div>
              <div className="pruefplan-liste-schritte">
                {plan.schritte.length} {plan.schritte.length === 1 ? 'Schritt' : 'Schritte'}
                {isDisabled && ' (nicht verfügbar)'}
              </div>
            </div>
            <div className="pruefplan-liste-pfeil">
              {isDisabled ? '⊘' : '▶'}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default PruefplanListe;
