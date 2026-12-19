// Printable QR card for the judges' table (A4, 2 cards). Print from the browser: Ctrl+P.
export const metadata = { title: "Khaansi Ginti · Judges' QR card" };
function Card() {
  return (
    <div className="qrcard">
      <h2>🫁 Khaansi Ginti</h2>
      <p className="lead">Try it on <b>your own phone</b></p>
      <img src="/try-qr.svg" alt="QR code to khaansi-ginti.vercel.app/try" />
      <ol><li>Scan with your phone camera</li><li>Tap <b>Teach Judge 1</b>, allow the mic, cough 3 times</li><li>Tap <b>Listen</b>: cough, clap or talk. It says whose cough it was</li></ol>
      <p className="small">khaansi-ginti.vercel.app/try · Sound never leaves your phone</p>
      <p className="small">Crystal Pamecha · Shri Veer Patta Sr Sec School, Amet</p>
    </div>
  );
}
export default function Page() { return <main className="cards"><Card /><Card /></main>; }
