// ─────────────────────────────────────────────────────────────
//  THE DROP: Holiday Edition  ·  settings
// ─────────────────────────────────────────────────────────────
// 1) Paste your Firebase web config here (see README.md, 10 minutes, free).
//    Until you do, the game runs in DEMO MODE with elf bots.
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyBtLB0lih0JNMbrarV2B_8cUzGH6Lkbv3Y",
  authDomain: "the-drop-990ab.firebaseapp.com",
  databaseURL: "https://the-drop-990ab-default-rtdb.firebaseio.com",
  projectId: "the-drop-990ab",
  storageBucket: "the-drop-990ab.firebasestorage.app",
  messagingSenderId: "869050524805",
  appId: "1:869050524805:web:f2aab64122e05041d975ec",
  measurementId: "G-7FWGF2HC80"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

// 2) Game rules. Change freely.
export const settings = {
  rounds: 15,
  pickSeconds: 20,     // everyone picks a landing slot
  stopSeconds: 10,     // the Dropper (rounds 1-8) or The House (rounds 9-15) controls Santa's arm
  demoBots: 8,         // bots used when Firebase isn't set up
};

// 3) Voices and crowd clips. Drop MP3s with these exact names into /audio and they
//    play automatically. Any file that's missing falls back to the built-in voice.
//    The lines to record are in audio/VOICE-SCRIPT.md.
export const customAudio = {
  rounds: Object.fromEntries(Array.from({ length: 14 }, (_, i) => [i + 1, `audio/round-${i + 1}.mp3`])),
  finalRound: "audio/final-round.mp3",
  story: [1, 2, 3, 4, 5].map(n => `audio/story-${n}.mp3`),   // the 5 storybook pages
  twist: "audio/twist.mp3",
  applause: [],        // e.g. ["audio/clap-1.mp3", "audio/clap-2.mp3"]  (cycled per round)
  amazed: "",          // e.g. "audio/amazed-crowd.mp3"  (1st place reveal)
};
