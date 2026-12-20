# Ví dụ Request / Response API (QEMS v7)

## 1. Kiểm tra trạng thái kho vật lý
```bash
curl -s http://127.0.0.1:8003/api/physical-storage/status
```
Phản hồi mẫu:
```json
{
  "rootFolderName": "kho_minh_chung",
  "totalDirs": 48,
  "totalFiles": 124,
  "totalBytes": 1843200,
  "tree": []
}
```

## 2. Đồng bộ cây thư mục xuống máy cục bộ
```bash
curl -s -X POST http://127.0.0.1:8003/api/physical-storage/sync-tree \
  -H "Content-Type: application/json" \
  -d '{"items":[{"folder":{"standardSetCode":"MOET-04-2025","programCode":"CNTT-UD","standardCode":"TC 1","criterionCode":"1.1","evidenceCode":"H1.01.01.01"},"meta":{"id":"ev-1","code":"H1.01.01.01","title":"Quyết định ban hành CĐR","status":"DRAFT"}}]}'
```

## 3. Tải bản sao lưu toàn bộ kho vật lý (.ZIP)
```bash
curl -L -o QEMS_backup.zip http://127.0.0.1:8003/api/physical-storage/backup-zip
```

Đặc tả đầy đủ xem tại `docs/openapi.json` (và `evidence_files/openapi.yaml` cho module Django gốc).
