// reporters/terminalTableReporter.cjs
const path = require("path");

const ICON = {
  passed: "✓",
  failed: "✗",
  skipped: "⟳", // or "⏭"
};

function clip(str, max = 80) {
  if (!str) return "";
  const s = String(str).replace(/\s+/g, " ").trim(); // squash spaces
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

class TerminalTableReporter {
  onRunComplete(_, results) {
    const rows = [];

    for (const file of results.testResults) {
      const short = path.basename(file.testFilePath);
      for (const t of file.testResults) {
        const msRaw = typeof t.duration === "number" ? t.duration : 0;
        rows.push({
          file: short,
          test: clip(t.fullName, 78),
          status: ICON[t.status] || t.status,
          duration_ms: Number(msRaw.toFixed(1)),
        });
      }
    }

    if (!rows.length) return;

    // sort: file asc, then duration desc
    rows.sort((a, b) =>
      a.file === b.file
        ? b.duration_ms - a.duration_ms
        : a.file.localeCompare(b.file)
    );

    console.log("\nJest Test Duration Summary");
    console.table(rows);

    const total = rows.reduce((s, r) => s + r.duration_ms, 0);
    const passed = rows.filter(r => r.status === ICON.passed).length;
    const failed = rows.filter(r => r.status === ICON.failed).length;
    const skipped = rows.filter(r => r.status === ICON.skipped).length;

    console.log(
      `Totals → tests: ${rows.length} | ✓ ${passed} · ✗ ${failed} · ⟳ ${skipped} | time: ${total.toFixed(1)} ms`
    );
  }
}

module.exports = TerminalTableReporter;
