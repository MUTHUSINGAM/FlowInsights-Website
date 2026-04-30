import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';

// Firebase configuration - These values come from Firebase Console
// Go to Project Settings > General > Your apps > SDK setup and configuration
// TEMPORARY: Hardcoded values for testing (replace with env vars in production)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyAHbd_-eIj0sCE5HScMPiJfm6FPxmZbjb4",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "flowinsights-c3c0a.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "flowinsights-c3c0a",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "flowinsights-c3c0a.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "232736997215",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:232736997215:web:ea63c68d072d0a0e2e80ea"
};

// Debug: Log config to check if env vars are loaded (remove in production)
console.log('🔧 Firebase Config Check:', {
  hasApiKey: !!firebaseConfig.apiKey,
  apiKeyPrefix: firebaseConfig.apiKey?.substring(0, 10),
  hasAuthDomain: !!firebaseConfig.authDomain,
  projectId: firebaseConfig.projectId
});

// Validate that we have the required config
if (!firebaseConfig.apiKey || firebaseConfig.apiKey === 'your-api-key') {
  console.error('❌ Firebase API Key is missing!');
  console.error('Make sure:');
  console.error('1. .env file exists in project root');
  console.error('2. VITE_FIREBASE_API_KEY is set in .env');
  console.error('3. Dev server was restarted after adding .env');
  throw new Error('Firebase configuration is incomplete. Check .env file.');
}

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// Configure Google provider
googleProvider.setCustomParameters({
  prompt: 'select_account' // Always show account selection
});

// Google Sign-In
export const signInWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    
    // Get the ID token for backend authentication
    const idToken = await user.getIdToken();
    
    return {
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
      },
      idToken,
    };
  } catch (error) {
    console.error('Google sign-in error:', error);
    throw error;
  }
};

// Sign out
export const signOutUser = async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Sign out error:', error);
    throw error;
  }
};

export { auth };
