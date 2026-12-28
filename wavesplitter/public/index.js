import Toastify from "https://esm.sh/toastify-js@1.12.0";
import saveAs from "https://esm.sh/file-saver@2.0.5";
import JSZip from "https://esm.sh/jszip@3.10.1";
import WaveSurfer from "https://esm.sh/wavesurfer.js@7";
import Hover from "https://esm.sh/wavesurfer.js@7/dist/plugins/hover.esm.js";
import { createIcons, Play, Pause, Download } from "https://esm.sh/lucide";

const $ = (id) => document.getElementById(id);
const loader = $("loader");
const modelSelect = $("model_filename");
const submitBtn = $("submit-btn");
const resultsSection = $("results");
const stemsList = $("stems-list");
const downloadZipBtn = $("download-zip-btn");

let activePlayers = [];
let activeUrls = [];

const formatTime = (sec) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
};

const clearResults = () => {
    activePlayers.forEach((ws) => ws.destroy());
    activePlayers = [];
    activeUrls.forEach((url) => URL.revokeObjectURL(url));
    activeUrls = [];
    stemsList.innerHTML = "";
    resultsSection.classList.add("hidden");
};

const renderStem = (filename, blob) => {
    const url = URL.createObjectURL(blob);
    activeUrls.push(url);

    const card = document.createElement("div");
    card.className = "bg-[#0f172a] border border-[#334155] rounded-[8px] p-4";

    const title = document.createElement("div");
    title.className = "text-[0.875rem] font-medium text-[#f8fafc] truncate mb-2";
    title.textContent = filename;

    const waveformEl = document.createElement("div");
    waveformEl.className = "my-2 cursor-pointer";

    const controls = document.createElement("div");
    controls.className = "flex items-center justify-between gap-2 mt-2";

    const leftControls = document.createElement("div");
    leftControls.className = "flex items-center gap-3";

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className =
        "px-3 py-1.5 bg-[#334155] hover:bg-[#475569] text-[#f8fafc] text-[0.8rem] font-medium border-0 rounded-[6px] cursor-pointer inline-flex items-center gap-1.5 transition-[background] duration-150";
    playBtn.innerHTML = `<i data-lucide="play" class="w-3.5 h-3.5"></i><span>Play</span>`;

    const timeEl = document.createElement("span");
    timeEl.className = "text-[0.8rem] text-[#94a3b8] tabular-nums";
    timeEl.textContent = "0:00 / 0:00";

    const downloadBtn = document.createElement("button");
    downloadBtn.type = "button";
    downloadBtn.className =
        "px-3 py-1.5 bg-[#38bdf8] hover:bg-[#0ea5e9] text-[#0f172a] text-[0.8rem] font-semibold border-0 rounded-[6px] cursor-pointer inline-flex items-center gap-1.5 transition-[background] duration-150";
    downloadBtn.innerHTML = `<i data-lucide="download" class="w-3.5 h-3.5"></i><span>Download</span>`;
    downloadBtn.addEventListener("click", () => saveAs(blob, filename));

    leftControls.append(playBtn, timeEl);
    controls.append(leftControls, downloadBtn);
    card.append(title, waveformEl, controls);
    stemsList.appendChild(card);

    createIcons({ icons: { Play, Pause, Download }, attrs: { class: "w-3.5 h-3.5" } });

    const ws = WaveSurfer.create({
        container: waveformEl,
        url,
        waveColor: "#475569",
        progressColor: "#38bdf8",
        cursorColor: "#f8fafc",
        barWidth: 2,
        barGap: 1,
        height: 56,
        plugins: [
            Hover.create({
                lineColor: "#38bdf8",
                lineWidth: 1,
                labelBackground: "#1e293b",
                labelColor: "#f8fafc",
                labelSize: "11px",
            }),
        ],
    });

    const setPlayState = (playing) => {
        playBtn.innerHTML = playing
            ? `<i data-lucide="pause" class="w-3.5 h-3.5"></i><span>Pause</span>`
            : `<i data-lucide="play" class="w-3.5 h-3.5"></i><span>Play</span>`;
        createIcons({ icons: { Play, Pause }, attrs: { class: "w-3.5 h-3.5" } });
    };

    const updateTime = () => {
        timeEl.textContent = `${formatTime(ws.getCurrentTime())} / ${formatTime(ws.getDuration())}`;
    };

    ws.on("ready", updateTime);
    ws.on("timeupdate", updateTime);
    ws.on("play", () => setPlayState(true));
    ws.on("pause", () => setPlayState(false));
    ws.on("finish", () => setPlayState(false));

    playBtn.addEventListener("click", () => ws.playPause());
    activePlayers.push(ws);
};

const toast = (text, bg = "#1e1e2e") =>
    Toastify({
        text,
        duration: 3500,
        gravity: "bottom",
        position: "right",
        style: { background: bg, color: "#cdd6f4", borderRadius: "0px" },
    }).showToast();

async function loadModels() {
    try {
        const models = await fetch("/models/available").then((r) => (r.ok ? r.json() : []));
        models.forEach((m) => modelSelect.add(new Option(m, m)));
    } catch {
        toast("Failed to load models", "#f38ba8");
    }
}

$("separate-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = $("file").files[0];
    if (!file) return;

    const body = new FormData(e.target);
    if (!modelSelect.value) body.delete("model_filename");

    submitBtn.disabled = true;
    $("loader-text").textContent = "Separating audio... this may take a moment.";
    loader.style.display = "grid";
    clearResults();

    try {
        const res = await fetch("/separate", { method: "POST", body });
        if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);

        const base = file.name.replace(/\.[^/.]+$/, "");
        const zipBlob = await res.blob();
        const zip = await JSZip.loadAsync(zipBlob);
        const entries = Object.values(zip.files).filter((entry) => !entry.dir);

        for (const entry of entries) {
            const stemBlob = await entry.async("blob");
            const filename = entry.name.split("/").pop() || entry.name;
            renderStem(filename, stemBlob);
        }

        downloadZipBtn.onclick = () => saveAs(zipBlob, `${base}_stems.zip`);
        resultsSection.classList.remove("hidden");
        toast("Done! Stems ready to preview and download.", "#1e1e2e");
    } catch (err) {
        toast(`Error: ${err.message}`, "#f38ba8");
    } finally {
        submitBtn.disabled = false;
        loader.style.display = "none";
    }
});

Promise.all([
    new Promise((r) => window.addEventListener("load", r, { once: true })),
    loadModels(),
]).finally(() => (loader.style.display = "none"));
