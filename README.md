# 🎙️ Meri Awaaz — Voice-First Digital CV, Khata & Job Marketplace for Daily-Wage Workers

**Meri Awaaz** is a voice-first, multilingual Progressive Web App (PWA) designed to empower Pakistan's 20M+ skilled daily-wage workers (Electricians, Plumbers, Masons, Painters, Carpenters, AC Technicians) with a **Digital CV / Resume**, an effortless **Voice Khata (Ledger)**, and direct **Customer Job Matching** across **5 Pakistani languages** (Urdu, Punjabi, Pashto, Saraiki, and Sindhi).

🔗 **Live Deployment:** https://meri-awaaz-dsmq.vercel.app 
🎨 **Google Stitch UI Design:** https://stitch.google.com/projects/6051944030629859671

---

## 🎯 Problem Statement
Skilled daily-wage workers in Pakistan face three major barriers:
1. **Irregular Work & Lack of Digital Identity:** Unlike corporate professionals who have CVs/Resumes, skilled technicians rely purely on word-of-mouth and lack a verifiable digital profile to showcase their trade, ratings, and experience.
2. **Unrecorded Credit & Ledger Loss:** During busy workdays, workers struggle to manually type or track customer payments and pending balances (*udhaar*).
3. **Literacy & Language Barriers:** Most apps are built in English text, excluding workers who communicate best in Urdu, Punjabi, Pashto, Saraiki, or Sindhi.

---

## ✨ Key Features
* **🗣️ Voice-Guided Registration & Multilingual Audio UI:** Supports **Urdu, Punjabi, Pashto, Saraiki, and Sindhi** with on-screen **Speaker (🔊)** audio guides and one-tap voice form auto-fill via Gemini 2.5 Flash.
* **🪪 Skilled Worker Digital CV & Visiting Card:** Automatically generates a public profile displaying trade, city, verified customer ratings, and completed jobs (while keeping personal wallet earnings private), shareable directly on WhatsApp.
* **📒 Voice Khata (Hisaab Kitaab) & Instant PNG Receipts:** Workers speak naturally in any regional dialect to log total job fees, cash received, and pending balances—auto-updating their private wallet and generating downloadable WhatsApp receipts.
* **📸 Multimodal "Total Kharcha" Estimator & Worker Matching:** Customers upload a photo of a repair or installation issue; Gemini Vision estimates fair market PKR costs and recommends nearby registered workers matching that trade.
* **💬 Real-Time Firebase Chat & Voice Pop-Up Alerts:** Instant customer-to-worker messaging powered by Cloud Firestore (`onSnapshot`) with top pop-up notifications and text-to-speech playback so workers never miss a lead.

---

## 🛠️ Tech Stack & Google Ecosystem
* **Frontend:** React 19, TypeScript, Vite, Tailwind CSS (Mobile-First PWA)
* **AI Engine:** Google Gemini 2.5 Flash (`@google/genai` — Audio Transcription, Structured JSON Extraction, Multimodal Vision Cost Estimation, and Text-to-Speech)
* **Backend & Real-Time Sync:** Google Firebase Cloud Firestore (`accounts`, `profiles`, `khataEntries`, `messages`, `jobs`)
* **UI Prototyping:** Google Stitch
* **Development & Deployment:** Google AI Studio & Vercel

---

## 🚀 Local Setup Instructions
1. Clone the repository:
   ```bash
   git clone https://github.com
   cd Meri-Awaaz
   ```
2. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```
3. Create a `.env` file in the root directory and add your Gemini API key:
   ```env
   VITE_GEMINI_API_KEY=your_gemini_api_key_here
   ```
4. Run the development server:
   ```bash
   npm run dev
   ```

---

## 👥 Team Details & Contributions
* **Dilawar Khan (Team Lead & Full-Stack AI Developer):** Product architecture, Gemini 2.5 Flash multimodal voice/vision integration, Firebase Firestore real-time database sync, Google Stitch UI/UX design, and Vercel deployment.
* **Bilawal Wajid (Co-Creator — Product Testing, UI/UX & Documentation):** Regional language voice testing, user flow validation, technical documentation, and product demo presentation.
