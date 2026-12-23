import "./globals.css";
export const metadata = { title: "Khaansi Ginti · Night cough counter", description: "Counts coughs at night, on your own device. A school student's project." };
export const viewport = { width: "device-width", initialScale: 1, themeColor: "#0b3d6b" };
// Weak internet can lose one of our own files, and then every button on the page stays dead.
// So the page opens itself again, up to 3 times. After that it says so and shows a button.
// Once the page works (kgAlive) this does nothing, so a night watch is never stopped by it.
const GUARD = `addEventListener("error", function (e) {
  var f = (e.target && (e.target.src || e.target.href)) || "";
  if (window.kgAlive || window.kgLost || f.indexOf(location.origin + "/_next/") !== 0) return;
  window.kgLost = true;
  var n = Number(sessionStorage.kg_tries || 0);
  if (n < 3) { sessionStorage.kg_tries = n + 1; setTimeout(function () { location.reload(); }, 1000 * (n + 1)); return; }
  sessionStorage.kg_tries = 0;
  var d = document.createElement("div"); d.className = "weaknet"; d.setAttribute("role", "alert");
  d.innerHTML = "The internet is weak here, so the app did not open fully. <button onclick='location.reload()'>🔄 Open again</button>";
  if (document.body) document.body.prepend(d); else addEventListener("DOMContentLoaded", function () { document.body.prepend(d); });
}, true);`;
export default function RootLayout({ children }) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: GUARD }} /></head><body suppressHydrationWarning>{children}</body></html>;
}
