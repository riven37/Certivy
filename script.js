const $ = (id) => document.getElementById(id);
const kanvas = $("kanvas");
const ctx = kanvas.getContext("2d");
let gambar = null;
let sibuk = false; // true selama proses unduh berjalan

let peserta = []; // diisi dari file impor

function gambarSertifikat({ nama, nomor }) {
  if (!gambar) return;
  kanvas.width = gambar.width;
  kanvas.height = gambar.height;
  ctx.drawImage(gambar, 0, 0);
  ctx.fillStyle = $("warna").value;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const ukuran = (kanvas.width * $("ukuran").value) / 100;
  const tengah = kanvas.width / 2;
  ctx.font = `bold ${ukuran}px Georgia`;
  ctx.fillText(
    nama,
    tengah,
    (kanvas.height * $("posisi").value) / 100,
    kanvas.width * 0.8,
  );
  ctx.font = `${ukuran * 0.45}px Georgia`;
  ctx.fillText(
    nomor,
    tengah,
    (kanvas.height * $("posisiNomor").value) / 100,
    kanvas.width * 0.8,
  );
}

function aturTombol() {
  const nonaktif = sibuk || !gambar || peserta.length === 0;
  $("unduh").disabled = nonaktif;
  $("unduhPdf").disabled = nonaktif;
}

function perbarui() {
  if (sibuk) return; // jangan mengganggu kanvas yang sedang diekspor
  gambarSertifikat(
    peserta[0] || { nama: "Contoh Nama", nomor: "Contoh Nomor" },
  );
  aturTombol();
}

$("desain").onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    gambar = img;
    perbarui();
  };
  img.onerror = () => alert("Gambar tidak bisa dibuka.");
  img.src = URL.createObjectURL(file);
};

$("data").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  peserta = []; // jangan pakai data lama jika impor gagal
  try {
    const wb = file.name.toLowerCase().endsWith(".csv")
      ? XLSX.read(await file.text(), { type: "string", raw: true })
      : XLSX.read(await file.arrayBuffer());
    const baris = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {
      raw: false,
      defval: "",
    });
    peserta = baris
      .map((b) => {
        const data = {};
        for (const k in b) data[k.trim().toLowerCase()] = String(b[k]).trim();
        return { nama: data.nama, nomor: data.nomor || "" };
      })
      .filter((p) => p.nama);
    if (!peserta.length) alert('Kolom "nama" tidak ditemukan atau kosong.');
  } catch {
    alert("File data tidak bisa dibaca.");
  }
  $("info").textContent = peserta.length
    ? `${peserta.length} peserta dimuat.`
    : 'Belum ada data peserta. File perlu kolom "nama" dan "nomor".';
  perbarui();
};

["posisi", "posisiNomor", "ukuran", "warna"].forEach(
  (id) => ($(id).oninput = perbarui),
);

// Mengunci tombol dan input selama ekspor, lalu memulihkannya
async function jalankanEkspor(proses) {
  const input = ["desain", "data", "posisi", "posisiNomor", "ukuran", "warna"];
  sibuk = true;
  input.forEach((id) => ($(id).disabled = true));
  aturTombol();
  try {
    await proses(peserta);
  } catch (err) {
    console.error(err);
    alert("Gagal membuat file: " + err.message);
  } finally {
    sibuk = false;
    input.forEach((id) => ($(id).disabled = false));
    $("status").textContent = "";
    perbarui();
  }
}

$("unduh").onclick = () =>
  jalankanEkspor(async (peserta) => {
    const zip = new JSZip();
    for (const [i, p] of peserta.entries()) {
      $("status").textContent = `Memproses ${i + 1} dari ${peserta.length}`;
      gambarSertifikat(p);
      const blob = await new Promise((selesai) =>
        kanvas.toBlob(selesai, "image/png"),
      );
      // Ganti karakter yang tidak boleh ada di nama file
      const namaAman = p.nama.replace(/[\\/:*?"<>|]/g, "-");
      zip.file(`${i + 1}-${namaAman}.png`, blob);
    }

    $("status").textContent = "Membuat ZIP...";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await zip.generateAsync({ type: "blob" }));
    a.download = "sertifikat.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

$("unduhPdf").onclick = () =>
  jalankanEkspor(async (peserta) => {
    // Halaman mengikuti rasio desain, sisi terpanjang seukuran A4 (842 pt)
    const skala = 842 / Math.max(gambar.width, gambar.height);
    const lebar = gambar.width * skala;
    const tinggi = gambar.height * skala;
    const arah = lebar > tinggi ? "landscape" : "portrait";
    const pdf = new jspdf.jsPDF({
      orientation: arah,
      unit: "pt",
      format: [lebar, tinggi],
    });

    for (const [i, p] of peserta.entries()) {
      $("status").textContent = `Memproses ${i + 1} dari ${peserta.length}`;
      gambarSertifikat(p);
      // Latar putih di belakang area transparan, agar tidak menjadi hitam di JPEG
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, kanvas.width, kanvas.height);
      ctx.globalCompositeOperation = "source-over";

      if (i > 0) pdf.addPage([lebar, tinggi], arah);
      pdf.addImage(
        kanvas.toDataURL("image/jpeg", 0.92),
        "JPEG",
        0,
        0,
        lebar,
        tinggi,
      );
      await new Promise((selesai) => setTimeout(selesai, 0)); // beri waktu layar diperbarui
    }
    await pdf.save("sertifikat.pdf", { returnPromise: true });
  });
