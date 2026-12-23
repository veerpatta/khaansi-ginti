// /try was a separate "trial" page for judges. Since 23 Dec 2026 there is ONE app: old QR cards still work.
export default { async redirects() { return [{ source: "/try", destination: "/", permanent: false }]; } };
