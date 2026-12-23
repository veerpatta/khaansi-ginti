// Before each build: copy the AI ear's program (MediaPipe wasm, 22 MB) from node_modules to public/ai,
// so the website serves it itself and the browser can keep it for offline use. Not kept in git.
import { copyFileSync, mkdirSync } from "fs";
const from = "node_modules/@mediapipe/tasks-audio/wasm", to = "public/ai";
mkdirSync(to, { recursive: true });
for (const f of ["audio_wasm_internal.js", "audio_wasm_internal.wasm"]) copyFileSync(`${from}/${f}`, `${to}/${f}`);
console.log("AI ear files copied to public/ai");
