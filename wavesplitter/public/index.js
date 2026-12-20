import Toastify from "https://esm.sh/toastify-js@1.12.0";
import saveAs from "https://esm.sh/file-saver@2.0.5";

const $ = (id) => document.getElementById(id);
const loader = $("loader");
const modelSelect = $("model_filename");
const submitBtn = $("submit-btn");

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
        const models = await fetch("/models/uvr").then((r) => (r.ok ? r.json() : []));
        models.forEach((m) => modelSelect.add(new Option(m, m)));
    } catch {
        toast("Failed to load UVR models", "#f38ba8");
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

    try {
        const res = await fetch("/separate", { method: "POST", body });
        if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);

        const base = file.name.replace(/\.[^/.]+$/, "");
        saveAs(await res.blob(), `${base}_stems.zip`);
        toast("Done! Stems ZIP downloaded.", "#1e1e2e");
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