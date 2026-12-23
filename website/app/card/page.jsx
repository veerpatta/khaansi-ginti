// Printable QR card for the judges' table (A4, 2 cards). Print from the browser: Ctrl+P.
export const metadata = { title: "Khaansi Ginti · Judges' QR card" };
function Card() {
  return (
    <div className="qrcard">
      <h2>🫁 Khaansi Ginti</h2>
      <p className="lead">Open the app on <b>your own phone</b></p>
      <img src="/try-qr.svg" alt="QR code to khaansi-ginti.vercel.app" />
      <ol><li>Scan with your phone camera</li><li>Type your name, tap <b>Teach</b>, allow the mic, cough 3 times</li><li>Tap <b>Start listening</b>: cough, clap or talk. It says: you, someone else, or Not sure</li></ol>
      <p className="small">khaansi-ginti.vercel.app · Counts on your phone. The short test sound also goes to Google's Gemini AI for a second count (untick to stop). Night sound never leaves the phone.</p>
    </div>
  );
}
export default function Page() { return <main className="cards"><Card /><Card /></main>; }
