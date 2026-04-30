# 🔌 FlowInsight Website Integration Guide

This guide explains how to integrate FlowInsight into your existing website so users can click a "Try Now" button and access the app.

---

## 📋 Table of Contents

1. [Quick Start](#quick-start)
2. [Integration Methods](#integration-methods)
3. [Setup Instructions](#setup-instructions)
4. [Configuration](#configuration)
5. [Security Considerations](#security-considerations)
6. [Troubleshooting](#troubleshooting)

---

## 🚀 Quick Start

### Step 1: Deploy FlowInsight

First, deploy FlowInsight to get a public URL:

```bash
# Option A: Deploy to Vercel (Recommended)
1. Push code to GitHub
2. Connect repo to Vercel
3. Add environment variables (see SETUP_AND_TESTING.md)
4. Deploy automatically
5. Get URL: https://your-app.vercel.app

# Option B: Deploy to another platform
- Netlify, Railway, Render, etc.
- Follow their deployment guides
- Ensure environment variables are set
```

### Step 2: Choose Integration Method

Pick the method that works best for your website:

| Method | Best For | Complexity |
|--------|----------|------------|
| **Simple Link** | Quick integration, opens in new tab | ⭐ Easy |
| **Modal/Iframe** | Embedded experience, stays on your site | ⭐⭐ Medium |
| **React Component** | React/Next.js websites | ⭐⭐ Medium |
| **WordPress Plugin** | WordPress sites | ⭐⭐⭐ Advanced |

---

## 🔧 Integration Methods

### Method 1: Simple Link (Easiest)

Just add a link that opens FlowInsight in a new tab:

```html
<!-- Add this button to your website -->
<a 
  href="https://your-flowinsight-app.vercel.app" 
  target="_blank"
  rel="noopener noreferrer"
  style="
    display: inline-block;
    padding: 18px 48px;
    background: linear-gradient(135deg, #f97316, #fb923c);
    color: white;
    text-decoration: none;
    border-radius: 50px;
    font-size: 18px;
    font-weight: 600;
  "
>
  Try FlowInsight Now →
</a>
```

**Pros:**
- ✅ Simplest to implement
- ✅ Works everywhere
- ✅ No iframe restrictions

**Cons:**
- ❌ Opens in new tab (users leave your site)
- ❌ Breaks continuity

---

### Method 2: Modal/Iframe Embed (Recommended)

Users click "Try Now" and FlowInsight opens in a modal on your site.

**Files Provided:**
- `integration/embed-example.html` - Complete HTML example
- Ready to use, just update the URL

**Implementation:**

```html
<!DOCTYPE html>
<html>
<head>
  <title>Your Website</title>
  <style>
    /* Modal styles */
    .flowinsight-modal {
      display: none;
      position: fixed;
      z-index: 10000;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      background-color: rgba(0, 0, 0, 0.8);
    }
    .flowinsight-modal.active {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .flowinsight-modal-content {
      width: 95%;
      height: 95%;
      max-width: 1400px;
      background: white;
      border-radius: 20px;
      overflow: hidden;
      position: relative;
    }
    .flowinsight-close {
      position: absolute;
      top: 20px;
      right: 20px;
      z-index: 10001;
      background: rgba(0, 0, 0, 0.5);
      color: white;
      border: none;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      cursor: pointer;
      font-size: 24px;
    }
    iframe {
      width: 100%;
      height: 100%;
      border: none;
    }
  </style>
</head>
<body>
  <!-- Your website content -->
  <h1>Welcome!</h1>
  
  <!-- Try Now Button -->
  <button onclick="openFlowInsight()">Try FlowInsight Now</button>

  <!-- Modal -->
  <div id="flowinsightModal" class="flowinsight-modal">
    <div class="flowinsight-modal-content">
      <button class="flowinsight-close" onclick="closeFlowInsight()">×</button>
      <iframe 
        id="flowinsightFrame" 
        src="about:blank"
        allow="camera; microphone; clipboard-write"
      ></iframe>
    </div>
  </div>

  <script>
    const FLOWINSIGHT_URL = 'https://your-flowinsight-app.vercel.app';
    const modal = document.getElementById('flowinsightModal');
    const iframe = document.getElementById('flowinsightFrame');

    function openFlowInsight() {
      iframe.src = FLOWINSIGHT_URL;
      modal.classList.add('active');
      document.body.style.overflow = 'hidden';
    }

    function closeFlowInsight() {
      modal.classList.remove('active');
      document.body.style.overflow = '';
      setTimeout(() => {
        if (!modal.classList.contains('active')) {
          iframe.src = 'about:blank';
        }
      }, 300);
    }

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('active')) {
        closeFlowInsight();
      }
    });

    // Close on backdrop click
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        closeFlowInsight();
      }
    });
  </script>
</body>
</html>
```

**Pros:**
- ✅ Keeps users on your site
- ✅ Professional experience
- ✅ Full-screen modal
- ✅ Easy to customize

**Cons:**
- ❌ Slightly more code
- ❌ Requires iframe permissions

---

### Method 3: React Component

For React/Next.js websites, use the provided component.

**File:** `integration/react-integration.jsx`

**Usage:**

```jsx
// 1. Copy react-integration.jsx to your React project
import FlowInsightIntegration from './integration/react-integration';

// 2. Use in your component
function YourLandingPage() {
  return (
    <div>
      <h1>Welcome to Our Website</h1>
      <p>Boost your productivity with FlowInsight</p>
      
      {/* Add the FlowInsight integration */}
      <FlowInsightIntegration />
    </div>
  );
}

export default YourLandingPage;
```

**Configuration:**

Add to your `.env`:
```env
REACT_APP_FLOWINSIGHT_URL=https://your-flowinsight-app.vercel.app
```

Or for Next.js:
```env
NEXT_PUBLIC_FLOWINSIGHT_URL=https://your-flowinsight-app.vercel.app
```

Then update the component to use:
```jsx
const FLOWINSIGHT_URL = process.env.NEXT_PUBLIC_FLOWINSIGHT_URL || 'http://localhost:3000';
```

**Pros:**
- ✅ React best practices
- ✅ TypeScript compatible
- ✅ Easy to customize
- ✅ Reusable component

---

### Method 4: WordPress Integration

For WordPress sites, create a shortcode:

```php
// Add to your theme's functions.php

function flowinsight_button_shortcode() {
    $flowinsight_url = 'https://your-flowinsight-app.vercel.app';
    
    return '
    <a 
        href="' . esc_url($flowinsight_url) . '" 
        target="_blank"
        rel="noopener noreferrer"
        class="flowinsight-button"
        style="
            display: inline-block;
            padding: 18px 48px;
            background: linear-gradient(135deg, #f97316, #fb923c);
            color: white;
            text-decoration: none;
            border-radius: 50px;
            font-size: 18px;
            font-weight: 600;
        "
    >
        Try FlowInsight Now →
    </a>';
}
add_shortcode('flowinsight_button', 'flowinsight_button_shortcode');

// Usage in WordPress:
// [flowinsight_button]
```

---

## ⚙️ Configuration

### Required Updates

**Before deploying, update these values:**

1. **In HTML files:**
```javascript
const FLOWINSIGHT_URL = 'https://YOUR-APP.vercel.app'; // ← Change this
```

2. **In React component:**
```javascript
const FLOWINSIGHT_URL = process.env.REACT_APP_FLOWINSIGHT_URL;
```

3. **In .env:**
```env
REACT_APP_FLOWINSIGHT_URL=https://YOUR-APP.vercel.app
```

### Optional Configurations

**Modal Behavior:**
```javascript
const CONFIG = {
  // Open mode
  openMode: 'modal', // 'modal' or 'newTab'
  
  // Close triggers
  allowEscapeToClose: true,
  allowBackdropClickToClose: true,
  
  // Modal size
  modalWidth: '95%',
  modalHeight: '95%',
  maxWidth: '1400px',
};
```

**Button Styling:**
```css
.flowinsight-button {
  /* Customize button appearance */
  padding: 18px 48px;
  background: linear-gradient(135deg, #f97316, #fb923c);
  color: white;
  border-radius: 50px;
  font-size: 18px;
  font-weight: 600;
  
  /* Add your brand colors */
  /* background: #YOUR_COLOR; */
}
```

---

## 🔒 Security Considerations

### iframe Permissions

FlowInsight needs these iframe permissions:

```html
<iframe
  src="https://your-app.vercel.app"
  allow="camera; microphone; clipboard-write; clipboard-read"
></iframe>
```

**Why each permission:**
- `camera` - For profile photos (optional)
- `microphone` - For voice input (optional)
- `clipboard-write` - For copy/paste functionality
- `clipboard-read` - For paste functionality

**Remove if not needed** - Feel free to remove permissions your users don't need.

### Content Security Policy (CSP)

If your site has a CSP, add:

```html
<meta 
  http-equiv="Content-Security-Policy" 
  content="
    frame-src https://your-flowinsight-app.vercel.app;
    connect-src https://your-flowinsight-app.vercel.app;
  "
>
```

### Cross-Origin Communication

FlowInsight can send messages to your website:

```javascript
// Listen for messages from FlowInsight
window.addEventListener('message', (event) => {
  // IMPORTANT: Verify origin for security
  if (event.origin !== 'https://your-flowinsight-app.vercel.app') return;
  
  // Handle messages
  switch (event.data.type) {
    case 'FLOWINSIGHT_READY':
      console.log('FlowInsight loaded');
      break;
    case 'FLOWINSIGHT_USER_AUTHENTICATED':
      console.log('User logged in:', event.data.user);
      // Optional: Track user in your analytics
      break;
    case 'FLOWINSIGHT_CLOSE_REQUEST':
      // FlowInsight requests to close (optional)
      closeModal();
      break;
  }
});
```

---

## 🐛 Troubleshooting

### Issue: Blank iframe

**Problem:** iframe shows white screen

**Solution:**
1. Check FlowInsight URL is correct and deployed
2. Verify no CORS issues in browser console
3. Check iframe src is set: `iframe.src = URL`
4. Ensure app is running: open URL directly in browser

### Issue: Modal won't close

**Problem:** Close button doesn't work

**Solution:**
1. Check z-index of close button is higher than modal
2. Verify click handler is attached:
```javascript
button.onclick = closeFlowInsight;
```
3. Check console for JavaScript errors

### Issue: Google Sign-In not working in iframe

**Problem:** Google OAuth blocked in iframe

**Solution:**
Google blocks OAuth in iframes. Options:
1. Open in new tab instead of modal
2. Use popup window:
```javascript
window.open(
  FLOWINSIGHT_URL,
  'flowinsight',
  'width=1200,height=800'
);
```
3. Keep modal but note users need to sign in with email first

### Issue: Styling conflicts

**Problem:** Your website CSS affects FlowInsight

**Solution:**
iframe content is isolated, but if you see conflicts:
1. Use unique class names: `flowinsight-*`
2. Increase specificity:
```css
.flowinsight-modal { /* your styles */ }
```
3. Add `!important` if needed (last resort)

### Issue: Mobile not working

**Problem:** Modal too large on mobile

**Solution:**
Add responsive styles:
```css
@media (max-width: 768px) {
  .flowinsight-modal-content {
    width: 100%;
    height: 100%;
    border-radius: 0;
  }
}
```

---

## 📝 Testing Checklist

Before launching, test these scenarios:

- [ ] Button appears correctly on your website
- [ ] Clicking button opens FlowInsight
- [ ] FlowInsight loads without errors
- [ ] Close button works (X button)
- [ ] Escape key closes modal
- [ ] Click outside modal closes it
- [ ] Google Sign-In works
- [ ] Email Sign-In works
- [ ] Mobile responsive (test on phone)
- [ ] Works in Chrome, Firefox, Safari, Edge
- [ ] No console errors
- [ ] Analytics tracking works (if added)

---

## 🎨 Customization Examples

### Match Your Brand Colors

```css
.flowinsight-button {
  /* Replace orange with your brand color */
  background: linear-gradient(135deg, #YOUR_COLOR_1, #YOUR_COLOR_2);
}
```

### Different Button Text

```html
<!-- Instead of "Try FlowInsight Now" -->
<button onclick="openFlowInsight()">
  Launch Dashboard →
</button>

<button onclick="openFlowInsight()">
  Start Free Trial
</button>

<button onclick="openFlowInsight()">
  Get Started
</button>
```

### Add Loading State

```javascript
function openFlowInsight() {
  // Show loading
  button.textContent = 'Loading...';
  button.disabled = true;
  
  // Open modal
  iframe.src = FLOWINSIGHT_URL;
  modal.classList.add('active');
  
  // Reset button
  setTimeout(() => {
    button.textContent = 'Try FlowInsight Now';
    button.disabled = false;
  }, 1000);
}
```

### Track Analytics

```javascript
function openFlowInsight() {
  // Google Analytics
  gtag('event', 'flowinsight_opened', {
    event_category: 'engagement',
    event_label: 'Try Now Button'
  });
  
  // Or Mixpanel
  mixpanel.track('FlowInsight Opened');
  
  // Or Segment
  analytics.track('FlowInsight Opened');
  
  // Then open modal
  modal.classList.add('active');
}
```

---

## 🚀 Deployment Checklist

Ready to go live? Complete this checklist:

### Pre-deployment:
- [ ] FlowInsight deployed and accessible
- [ ] Updated all URLs in integration code
- [ ] Tested on staging/dev environment
- [ ] Google Sign-In configured correctly
- [ ] Firebase environment variables set
- [ ] All buttons styled to match your brand

### Integration:
- [ ] Added button to your website
- [ ] Modal/iframe code added
- [ ] JavaScript functions working
- [ ] Close functionality tested
- [ ] Mobile responsive verified

### Testing:
- [ ] Desktop browsers tested (Chrome, Firefox, Safari, Edge)
- [ ] Mobile browsers tested (iOS Safari, Android Chrome)
- [ ] Sign-in flows work correctly
- [ ] No console errors
- [ ] Performance is acceptable

### Optional Enhancements:
- [ ] Analytics tracking added
- [ ] Loading states implemented
- [ ] Error handling added
- [ ] User feedback collected

---

## 📞 Support

Need help? Check these resources:

1. **Documentation:**
   - `SETUP_AND_TESTING.md` - Setup guide
   - `CHANGES.md` - Feature documentation
   - `README.md` - Architecture overview

2. **Example Files:**
   - `integration/embed-example.html` - Full HTML example
   - `integration/react-integration.jsx` - React component

3. **Common Issues:**
   - See Troubleshooting section above
   - Check browser console for errors
   - Verify all URLs are correct

---

## 🎉 You're Ready!

Your FlowInsight integration is complete! Users can now click "Try Now" on your website and access the full FlowInsight experience.

**Next Steps:**
1. Monitor user engagement
2. Collect feedback
3. Iterate and improve
4. Consider adding more integration points

Happy integrating! 🚀
