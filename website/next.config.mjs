// /try was a separate "trial" page for judges. Since 23 Dec 2026 there is ONE app: old QR cards still work.
// 30 Dec 2026: the big screen page /stage is gone too: the main page is the big screen.
export default { async redirects() { return ["/try", "/stage"].map(source => ({ source, destination: "/", permanent: false })); } };
