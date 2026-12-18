# e2e

Один файл на сценарий из `docs/spec/ACCEPTANCE.md`: `ac-<n>.spec.*`. Воркерам только на чтение:
сценарии пишет лид при планировании вехи, воркер делает так, чтобы они позеленели.

- `ac-22-gallery.spec.ts` — страница галереи (playground/gallery): все компоненты библиотеки, без Fallback/Ghost, клик по вкладке, `?renderer=2d`.
- `ac-22-report.spec.ts` — страница отчёта (playground/report): L1/L2 совпадают с tests/conformance/report.json.
