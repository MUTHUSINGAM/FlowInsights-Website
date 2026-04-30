import React, { useState } from 'react';

/**
 * FlowInsight React Integration Component
 * 
 * This component can be easily integrated into any React application.
 * It provides a "Try Now" button that opens FlowInsight in a modal.
 */

const FlowInsightIntegration = () => {
  const [isOpen, setIsOpen] = useState(false);

  // Configuration
  const FLOWINSIGHT_URL = process.env.REACT_APP_FLOWINSIGHT_URL || 'http://localhost:3000';

  const openFlowInsight = () => {
    setIsOpen(true);
  };

  const closeFlowInsight = () => {
    setIsOpen(false);
  };

  // Listen for messages from FlowInsight
  React.useEffect(() => {
    const handleMessage = (event) => {
      // Verify origin for security
      // if (event.origin !== FLOWINSIGHT_URL) return;

      switch (event.data.type) {
        case 'FLOWINSIGHT_READY':
          console.log('FlowInsight loaded');
          break;
        case 'FLOWINSIGHT_USER_AUTHENTICATED':
          console.log('User authenticated:', event.data.user);
          break;
        case 'FLOWINSIGHT_CLOSE_REQUEST':
          closeFlowInsight();
          break;
        default:
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Close on Escape key
  React.useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && isOpen) {
        closeFlowInsight();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  // Prevent body scroll when modal is open
  React.useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  return (
    <>
      {/* Your "Try Now" button */}
      <button
        onClick={openFlowInsight}
        style={{
          padding: '18px 48px',
          background: 'linear-gradient(135deg, #f97316, #fb923c)',
          color: 'white',
          border: 'none',
          borderRadius: '50px',
          fontSize: '18px',
          fontWeight: '600',
          cursor: 'pointer',
          boxShadow: '0 10px 30px rgba(249, 115, 22, 0.4)',
          transition: 'all 0.3s ease',
        }}
        onMouseEnter={(e) => {
          e.target.style.transform = 'translateY(-3px)';
          e.target.style.boxShadow = '0 15px 40px rgba(249, 115, 22, 0.5)';
        }}
        onMouseLeave={(e) => {
          e.target.style.transform = 'translateY(0)';
          e.target.style.boxShadow = '0 10px 30px rgba(249, 115, 22, 0.4)';
        }}
      >
        Try FlowInsight Now →
      </button>

      {/* Modal */}
      {isOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.8)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            animation: 'fadeIn 0.3s ease',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeFlowInsight();
            }
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '95%',
              height: '95%',
              maxWidth: '1400px',
              background: 'white',
              borderRadius: '20px',
              overflow: 'hidden',
              boxShadow: '0 20px 60px rgba(0, 0, 0, 0.3)',
              animation: 'slideUp 0.4s ease',
            }}
          >
            {/* Close button */}
            <button
              onClick={closeFlowInsight}
              style={{
                position: 'absolute',
                top: '20px',
                right: '20px',
                zIndex: 10000,
                background: 'rgba(0, 0, 0, 0.5)',
                color: 'white',
                border: 'none',
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                cursor: 'pointer',
                fontSize: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.3s ease',
              }}
              onMouseEnter={(e) => {
                e.target.style.background = 'rgba(0, 0, 0, 0.8)';
                e.target.style.transform = 'rotate(90deg)';
              }}
              onMouseLeave={(e) => {
                e.target.style.background = 'rgba(0, 0, 0, 0.5)';
                e.target.style.transform = 'rotate(0deg)';
              }}
            >
              ×
            </button>

            {/* FlowInsight iframe */}
            <iframe
              src={FLOWINSIGHT_URL}
              title="FlowInsight App"
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
              }}
              allow="camera; microphone; clipboard-write; clipboard-read"
            />
          </div>
        </div>
      )}

      {/* Add animations */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slideUp {
          from {
            transform: translateY(50px);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }
      `}</style>
    </>
  );
};

export default FlowInsightIntegration;

/**
 * USAGE EXAMPLE:
 * 
 * import FlowInsightIntegration from './integration/react-integration';
 * 
 * function YourWebsite() {
 *   return (
 *     <div>
 *       <h1>Welcome to Your Website</h1>
 *       <p>Click below to try FlowInsight</p>
 *       <FlowInsightIntegration />
 *     </div>
 *   );
 * }
 * 
 * ENVIRONMENT VARIABLES:
 * Add to your .env file:
 * REACT_APP_FLOWINSIGHT_URL=https://your-flowinsight-app.vercel.app
 */
