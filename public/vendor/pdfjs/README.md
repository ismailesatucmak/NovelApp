# pdf.js

Kaynak: `pdfjs-dist` 6.5.438 (`legacy/build`, `cmaps`, `standard_fonts`, `wasm`), Mozilla Foundation, Apache-2.0 (bkz. `LICENSE`).
Yazı tipleri ve resim çözücülerinin lisansları kendi klasörlerindedir.

Değişiklik (`pdf.worker.min.mjs`): yumuşak tire (U+00AD) yazıdan silinmez. Birçok dosyada satır sonu tiresi bu işaretle
kayıtlıdır; silinince ikiye bölünmüş kelimeler birleştirilemiyordu.

    (\p{Cf}+)  →  ([^\P{Cf}\u00ad]+)

Yeni sürüme geçerken bu değişiklik yeniden yapılmalıdır (`test/pdf.test.js` denetler).
