# ⚡ Quick Start Guide for Website Integration

**Hi Teammate!** 👋  
This guide helps you integrate FlowInsight into our existing website. Super easy, should take ~15 minutes.

---

## 📦 What You're Getting

FlowInsight is a productivity app that users can access by clicking a "Try Now" button on our website. It opens in a modal (or new tab - your choice).

**Features:**
- Google Sign-In (one-click login)
- Email/Password Sign-In (traditional)
- 8+ app integrations (ClickUp, Notion, GitHub, etc.)
- AI-powered task prioritization

---

## 🚀 Super Quick Setup (3 Steps)

### Step 1: Deploy FlowInsight

The easiest way is Vercel (free hosting):

1. **Push code to GitHub**
2. **Go to [Vercel](https://vercel.com)**
3. **Import GitHub repo**
4. **Add environment variables** (see `.env.example` files)
5. **Deploy** → Get URL like: `https://flowinsight-abc123.vercel.app`

**Detailed instructions:** See `SETUP_AND_TESTING.md`

---

### Step 2: Choose Your Integration Method

Pick ONE of these methods:

#### Option A: Simple Link (Easiest - 2 minutes) ⭐

Just add this to your website:

```html
<a 
  href="https://your-flowinsight-app.vercel.app" 
  target="_blank"
  class="try-now-button"
>
  Try FlowInsight Now →
</a>
```

**Pros:** Super easy, works everywhere  
**Cons:** Opens in new tab

---

#### Option B: Modal/Iframe (Recommended - 10 minutes) ⭐⭐

Copy this to your HTML:

```html
<!-- Add this where you want the button -->
<button onclick="openFlowInsight()">Try FlowInsight Now</button>

<!-- Add this before </body> -->
<script>
  window.FLOWINSIGHT_CONFIG = {
    appUrl: 'https://your-flowinsight-app.vercel.app', // ← Change this
    openMode: 'modal'
  };
</script>
<script src="integration/flowinsight-widget.js"></script>
```

**Files to copy:**
- `integration/flowinsight-widget.js` → Upload to your website

**Pros:** Professional, keeps users on our site  
**Cons:** Needs iframe permissions

**Full example:** See `integration/embed-example.html`

---

#### Option C: React Component (For React Sites - 15 minutes) ⭐⭐⭐

Copy `integration/react-integration.jsx` to your React project:

```jsx
import FlowInsightIntegration from './integration/react-integration';

function LandingPage() {
  return (
    <div>
      <h1>Welcome!</h1>
      <FlowInsightIntegration />
    </div>
  );
}
```

Add to `.env`:
```env
REACT_APP_FLOWINSIGHT_URL=https://your-flowinsight-app.vercel.app
```

**Pros:** React best practices, customizable  
**Cons:** Only works with React

---

### Step 3: Test It

1. **Open your website**
2. **Click "Try Now" button**
3. **Verify FlowInsight opens**
4. **Try Google Sign-In**
5. **Done!** 🎉

---

## 📁 Files You Need

All files are in the `integration/` folder:

| File | Purpose | When to Use |
|------|---------|-------------|
| `flowinsight-widget.js` | Magic script for any website | Option B (Modal) |
| `embed-example.html` | Complete working example | Reference/testing |
| `react-integration.jsx` | React component | Option C (React) |
| `INTEGRATION_GUIDE.md` | Detailed documentation | When you need more info |

---

## 🎨 Customization

### Change Button Text

```html
<!-- Instead of "Try Now", use: -->
<button onclick="openFlowInsight()">Launch Dashboard</button>
<button onclick="openFlowInsight()">Get Started</button>
<button onclick="openFlowInsight()">Start Free Trial</button>
```

### Match Your Brand Colors

```css
.try-now-button {
  /* Replace orange with your brand color */
  background: #YOUR_COLOR !important;
}
```

### Open in New Tab Instead of Modal

```javascript
window.FLOWINSIGHT_CONFIG = {
  appUrl: 'https://your-app.vercel.app',
  openMode: 'newTab' // ← Change from 'modal' to 'newTab'
};
```

---

## 🐛 Common Issues

### Issue: Button doesn't work

**Check:**
1. Is `flowinsight-widget.js` loaded?
   - View page source, search for "flowinsight-widget"
2. Is FLOWINSIGHT_CONFIG set before the script?
3. Any console errors? (F12 → Console tab)

**Fix:**
```html
<!-- Config MUST come before script -->
<script>
  window.FLOWINSIGHT_CONFIG = { ... };
</script>
<script src="flowinsight-widget.js"></script>
```

---

### Issue: Modal shows blank screen

**Check:**
1. Is the URL correct?
   - Try opening URL directly in browser
2. Is FlowInsight deployed and running?
3. Check browser console for errors

**Fix:**
Update URL in config:
```javascript
window.FLOWINSIGHT_CONFIG = {
  appUrl: 'https://your-actual-deployed-url.vercel.app', // ← Check this
};
```

---

### Issue: Google Sign-In doesn't work

**This is expected!** Google blocks OAuth in iframes.

**Options:**
1. Use `openMode: 'newTab'` instead of modal
2. Or, users can sign in with email/password (works in iframe)
3. Or, open in popup window:
```javascript
openMode: 'popup'
```

---

## 📊 Track User Engagement (Optional)

Want to know how many people click "Try Now"?

```javascript
window.FLOWINSIGHT_CONFIG = {
  appUrl: 'https://your-app.vercel.app',
  
  // Track when user opens FlowInsight
  onOpen: () => {
    // Google Analytics
    gtag('event', 'flowinsight_opened');
    
    // Or Mixpanel
    mixpanel.track('FlowInsight Opened');
    
    // Or your analytics
    console.log('User opened FlowInsight');
  }
};
```

---

## ✅ Quick Checklist

Before you call it done:

- [ ] FlowInsight is deployed (got a URL)
- [ ] Button added to website
- [ ] Clicked button → FlowInsight opens
- [ ] Can sign in (Google or email)
- [ ] Works on mobile (test on phone)
- [ ] No console errors
- [ ] Looks good on our website

---

## 🆘 Need Help?

### Documentation Files:
- **Integration details:** `integration/INTEGRATION_GUIDE.md`
- **Google Sign-In setup:** `GOOGLE_SIGNIN_SETUP.md`
- **General setup:** `SETUP_AND_TESTING.md`
- **Feature changes:** `CHANGES.md`

### Quick Reference:
```bash
# Start FlowInsight locally for testing
npm run dev:all

# View in browser
http://localhost:3000

# Backend API
http://localhost:8080
```

### Example Files:
- Full HTML example: `integration/embed-example.html`
- React component: `integration/react-integration.jsx`
- Widget script: `integration/flowinsight-widget.js`

---

## 🎉 You're Done!

That's it! Users can now click "Try Now" on our website and use FlowInsight.

**What happens:**
1. User clicks "Try Now"
2. FlowInsight opens (modal/tab/popup)
3. User signs in with Google or email
4. User gets their personal productivity dashboard

**Next steps:**
- Test with real users
- Collect feedback
- Monitor analytics
- Iterate and improve

Questions? Just ask! 🚀

---

## 💡 Pro Tips

### Tip 1: Test Both Sign-In Methods
- Google Sign-In: Fast, popular
- Email Sign-In: Works everywhere, no Google required

### Tip 2: Add to Multiple Pages
```html
<!-- Add button to multiple locations -->
<button data-flowinsight-open>Try Free</button>  <!-- Header -->
<button data-flowinsight-open>Get Started</button>  <!-- Hero -->
<a href="#" data-flowinsight-open>Launch App</a>  <!-- Footer -->
```

The script auto-attaches to all elements with `data-flowinsight-open` attribute!

### Tip 3: Preload for Faster Loading
```html
<!-- Add this in <head> for faster loading -->
<link rel="preconnect" href="https://your-flowinsight-app.vercel.app">
```

### Tip 4: Show Loading State
```javascript
document.querySelector('[data-flowinsight-open]').addEventListener('click', (e) => {
  e.target.textContent = 'Loading...';
  e.target.disabled = true;
});
```

---

**Happy integrating!** 🎊
