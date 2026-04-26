import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const templatePath = path.join(projectRoot, ".env.example");
const targetPath = path.join(projectRoot, ".env.local");

if (!fs.existsSync(templatePath)) {
  throw new Error(`Không tìm thấy file mẫu môi trường: ${templatePath}`);
}

if (fs.existsSync(targetPath)) {
  console.log(`Đã có ${targetPath}. Không ghi đè.`);
  process.exit(0);
}

fs.copyFileSync(templatePath, targetPath);
console.log(`Đã tạo ${targetPath} từ .env.example`);
console.log("Hãy mở file này và điền các giá trị thật trước khi chạy app.");
