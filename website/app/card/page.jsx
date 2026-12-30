// Printable QR card for the judges' table (A4, 2 cards). Print from the browser: Ctrl+P.
export const metadata = { title: "Khaansi Ginti · Judges' QR card" };
function Card() {
  return (
    <div className="qrcard">
      <h2>Khaansi Ginti</h2>
      <p className="lead">Open the app on <b>your own phone</b></p>
      <img src="/try-qr.svg" alt="QR code to khaansi-ginti.vercel.app" />
      <ol><li>Scan with your phone camera</li><li>Tap <b>Start counting</b> and allow the mic</li><li>Cough, then tap <b>Stop</b>. It shows how many coughs it heard</li></ol>
      <p className="small">khaansi-ginti.vercel.app · Counts on your phone. The short recording also goes to Google's Gemini AI for a second count (untick to stop). Night sound never leaves the phone.</p>
    </div>
  );
}
export default function Page() { return <main className="cards"><Card /><Card /></main>; }
