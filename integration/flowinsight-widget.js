/**
 * FlowInsight Widget - Simple Integration Script
 * 
 * Add this script to your website for instant FlowInsight integration.
 * 
 * USAGE:
 * 1. Add this script to your HTML: <script src="flowinsight-widget.js"></script>
 * 2. Add a button with data-flowinsight-open attribute
 * 3. Configure FLOWINSIGHT_CONFIG object (see below)
 */

(function() {
  'use strict';

  // ═══════════════════════════════════════════════════════════════
  // CONFIGURATION - Update these values
  // ═══════════════════════════════════════════════════════════════
  
  window.FLOWINSIGHT_CONFIG = window.FLOWINSIGHT_CONFIG || {
    // Your FlowInsight deployment URL (REQUIRED)
    appUrl: 'http://localhost:3000', // ← Change to your Vercel URL
    
    // Open behavior
    openMode: 'modal', // 'modal' or 'newTab' or 'popup'
    
    // Modal settings
    modalWidth: '95%',
    modalHeight: '95%',
    modalMaxWidth: '1400px',
    modalBorderRadius: '20px',
    
    // Close settings
    allowEscapeToClose: true,
    allowBackdropClickToClose: true,
    showCloseButton: true,
    
    // Popup settings (if openMode === 'popup')
    popupWidth: 1200,
    popupHeight: 800,
    popupPosition: 'center', // 'center' or 'top-right' or 'custom'
    
    // Callbacks
    onOpen: null,  // function() { console.log('opened'); }
    onClose: null, // function() { console.log('closed'); }
    onReady: null, // function() { console.log('ready'); }
    onUserAuthenticated: null, // function(user) { console.log('user:', user); }
    
    // Advanced
    debug: false,
    allowedOrigins: [], // Additional allowed origins for postMessage
  };

  const config = window.FLOWINSIGHT_CONFIG;
  
  // ═══════════════════════════════════════════════════════════════
  // Internal State
  // ═══════════════════════════════════════════════════════════════
  
  let modal = null;
  let iframe = null;
  let popupWindow = null;
  let isModalOpen = false;
  
  // ═══════════════════════════════════════════════════════════════
  // Utility Functions
  // ═══════════════════════════════════════════════════════════════
  
  function log(...args) {
    if (config.debug) {
      console.log('[FlowInsight]', ...args);
    }
  }
  
  function isOriginAllowed(origin) {
    const allowed = [config.appUrl, ...config.allowedOrigins];
    return allowed.some(url => origin.startsWith(url));
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Modal Creation
  // ═══════════════════════════════════════════════════════════════
  
  function createModal() {
    if (modal) return;
    
    log('Creating modal');
    
    // Create modal container
    modal = document.createElement('div');
    modal.id = 'flowinsight-modal';
    modal.style.cssText = `
      display: none;
      position: fixed;
      z-index: 999999;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      background-color: rgba(0, 0, 0, 0.8);
      align-items: center;
      justify-content: center;
      animation: flowinsight-fadeIn 0.3s ease;
    `;
    
    // Create modal content
    const modalContent = document.createElement('div');
    modalContent.style.cssText = `
      position: relative;
      width: ${config.modalWidth};
      height: ${config.modalHeight};
      max-width: ${config.modalMaxWidth};
      background: white;
      border-radius: ${config.modalBorderRadius};
      overflow: hidden;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
      animation: flowinsight-slideUp 0.4s ease;
    `;
    
    // Create close button
    if (config.showCloseButton) {
      const closeButton = document.createElement('button');
      closeButton.innerHTML = '×';
      closeButton.style.cssText = `
        position: absolute;
        top: 20px;
        right: 20px;
        z-index: 1000000;
        background: rgba(0, 0, 0, 0.5);
        color: white;
        border: none;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        cursor: pointer;
        font-size: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.3s ease;
      `;
      closeButton.onmouseover = () => {
        closeButton.style.background = 'rgba(0, 0, 0, 0.8)';
        closeButton.style.transform = 'rotate(90deg)';
      };
      closeButton.onmouseout = () => {
        closeButton.style.background = 'rgba(0, 0, 0, 0.5)';
        closeButton.style.transform = 'rotate(0deg)';
      };
      closeButton.onclick = closeFlowInsight;
      modalContent.appendChild(closeButton);
    }
    
    // Create iframe
    iframe = document.createElement('iframe');
    iframe.src = 'about:blank';
    iframe.allow = 'camera; microphone; clipboard-write; clipboard-read';
    iframe.title = 'FlowInsight App';
    iframe.style.cssText = `
      width: 100%;
      height: 100%;
      border: none;
    `;
    modalContent.appendChild(iframe);
    
    modal.appendChild(modalContent);
    document.body.appendChild(modal);
    
    // Add CSS animations
    if (!document.getElementById('flowinsight-styles')) {
      const style = document.createElement('style');
      style.id = 'flowinsight-styles';
      style.textContent = `
        @keyframes flowinsight-fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes flowinsight-slideUp {
          from {
            transform: translateY(50px);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }
      `;
      document.head.appendChild(style);
    }
    
    // Backdrop click
    if (config.allowBackdropClickToClose) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          closeFlowInsight();
        }
      });
    }
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Open Functions
  // ═══════════════════════════════════════════════════════════════
  
  function openModal() {
    log('Opening modal');
    createModal();
    
    iframe.src = config.appUrl;
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    isModalOpen = true;
    
    if (config.onOpen) {
      config.onOpen();
    }
  }
  
  function openNewTab() {
    log('Opening new tab');
    window.open(config.appUrl, '_blank', 'noopener,noreferrer');
    
    if (config.onOpen) {
      config.onOpen();
    }
  }
  
  function openPopup() {
    log('Opening popup');
    
    let left, top;
    if (config.popupPosition === 'center') {
      left = (screen.width - config.popupWidth) / 2;
      top = (screen.height - config.popupHeight) / 2;
    } else if (config.popupPosition === 'top-right') {
      left = screen.width - config.popupWidth - 20;
      top = 20;
    }
    
    const features = `
      width=${config.popupWidth},
      height=${config.popupHeight},
      left=${left},
      top=${top},
      menubar=no,
      toolbar=no,
      location=no,
      status=no
    `.replace(/\s+/g, '');
    
    popupWindow = window.open(config.appUrl, 'flowinsight', features);
    
    if (config.onOpen) {
      config.onOpen();
    }
  }
  
  function openFlowInsight() {
    log('Opening FlowInsight, mode:', config.openMode);
    
    switch (config.openMode) {
      case 'modal':
        openModal();
        break;
      case 'newTab':
        openNewTab();
        break;
      case 'popup':
        openPopup();
        break;
      default:
        log('Invalid openMode:', config.openMode);
        openModal(); // Default to modal
    }
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Close Function
  // ═══════════════════════════════════════════════════════════════
  
  function closeFlowInsight() {
    log('Closing FlowInsight');
    
    if (modal && isModalOpen) {
      modal.style.display = 'none';
      document.body.style.overflow = '';
      isModalOpen = false;
      
      // Clear iframe after animation
      setTimeout(() => {
        if (iframe && !isModalOpen) {
          iframe.src = 'about:blank';
        }
      }, 300);
    }
    
    if (popupWindow && !popupWindow.closed) {
      popupWindow.close();
    }
    
    if (config.onClose) {
      config.onClose();
    }
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Message Handling
  // ═══════════════════════════════════════════════════════════════
  
  window.addEventListener('message', (event) => {
    // Security: verify origin
    if (!isOriginAllowed(event.origin)) {
      log('Message from unauthorized origin:', event.origin);
      return;
    }
    
    log('Received message:', event.data);
    
    switch (event.data.type) {
      case 'FLOWINSIGHT_READY':
        log('FlowInsight app is ready');
        if (config.onReady) {
          config.onReady();
        }
        break;
        
      case 'FLOWINSIGHT_USER_AUTHENTICATED':
        log('User authenticated:', event.data.user);
        if (config.onUserAuthenticated) {
          config.onUserAuthenticated(event.data.user);
        }
        break;
        
      case 'FLOWINSIGHT_CLOSE_REQUEST':
        log('Close requested by FlowInsight');
        closeFlowInsight();
        break;
        
      default:
        log('Unknown message type:', event.data.type);
    }
  });
  
  // ═══════════════════════════════════════════════════════════════
  // Keyboard Shortcuts
  // ═══════════════════════════════════════════════════════════════
  
  if (config.allowEscapeToClose) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isModalOpen) {
        closeFlowInsight();
      }
    });
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Auto-attach to buttons
  // ═══════════════════════════════════════════════════════════════
  
  function attachToButtons() {
    const buttons = document.querySelectorAll('[data-flowinsight-open]');
    buttons.forEach(button => {
      if (!button.hasAttribute('data-flowinsight-attached')) {
        button.addEventListener('click', (e) => {
          e.preventDefault();
          openFlowInsight();
        });
        button.setAttribute('data-flowinsight-attached', 'true');
        log('Attached to button:', button);
      }
    });
  }
  
  // Attach on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachToButtons);
  } else {
    attachToButtons();
  }
  
  // Watch for dynamically added buttons
  if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(attachToButtons);
    observer.observe(document.body, { childList: true, subtree: true });
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Public API
  // ═══════════════════════════════════════════════════════════════
  
  window.FlowInsight = {
    open: openFlowInsight,
    close: closeFlowInsight,
    isOpen: () => isModalOpen || (popupWindow && !popupWindow.closed),
    config: config,
  };
  
  log('FlowInsight widget initialized');
  
})();

/**
 * ═══════════════════════════════════════════════════════════════
 * USAGE EXAMPLES
 * ═══════════════════════════════════════════════════════════════
 * 
 * 1. Basic HTML Button:
 *    <button data-flowinsight-open>Try FlowInsight</button>
 * 
 * 2. Custom Configuration:
 *    <script>
 *      window.FLOWINSIGHT_CONFIG = {
 *        appUrl: 'https://your-app.vercel.app',
 *        openMode: 'modal',
 *        onUserAuthenticated: (user) => {
 *          console.log('User logged in:', user);
 *          // Track in your analytics
 *        }
 *      };
 *    </script>
 *    <script src="flowinsight-widget.js"></script>
 * 
 * 3. Programmatic Control:
 *    <script>
 *      // Open FlowInsight
 *      FlowInsight.open();
 *      
 *      // Close FlowInsight
 *      FlowInsight.close();
 *      
 *      // Check if open
 *      if (FlowInsight.isOpen()) {
 *        console.log('FlowInsight is open');
 *      }
 *    </script>
 * 
 * 4. Multiple Buttons:
 *    <button data-flowinsight-open>Try Now</button>
 *    <a href="#" data-flowinsight-open>Launch App</a>
 *    <div data-flowinsight-open style="cursor: pointer;">Click Me</div>
 * 
 * 5. Analytics Integration:
 *    <script>
 *      window.FLOWINSIGHT_CONFIG = {
 *        appUrl: 'https://your-app.vercel.app',
 *        onOpen: () => {
 *          gtag('event', 'flowinsight_opened');
 *        },
 *        onUserAuthenticated: (user) => {
 *          gtag('event', 'flowinsight_signin', {
 *            user_id: user.id
 *          });
 *        }
 *      };
 *    </script>
 */
