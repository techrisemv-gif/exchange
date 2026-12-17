// Firebase settings for this app (Firebase console > Project settings > Your apps > Web app).
// These are not secret: the security rules in Firestore decide who can read what.
export const firebaseConfig = {
  apiKey: "AIzaSyCE8nbUPiPN1_ikoIqwParXt0uEpIuxyP8",
  authDomain: "techrise-exchange.firebaseapp.com",
  projectId: "techrise-exchange",
  storageBucket: "techrise-exchange.firebasestorage.app",
  messagingSenderId: "298692320501",
  appId: "1:298692320501:web:534cd9d60a742714b739bc"
};

// The Tech Rise admin login. Only this email can open the admin page,
// add shops and switch a shop on or off.
export const ADMIN_EMAIL = "techrise.mv@gmail.com";
