// ===== แก้ค่าในไฟล์นี้ไฟล์เดียว =====
export const CONFIG = {
  // วาง firebaseConfig จาก Firebase Console (ถ้า apiKey ว่าง = โหมดทดลอง เก็บรูปในเครื่องนี้)
  firebase: {
    apiKey: "",
    authDomain: "",
    projectId: "",
    storageBucket: "",
    appId: ""
  },
  fanpageUrl: "",              // เช่น "https://www.facebook.com/ชื่อเพจ"
  fanpageName: "แฟนเพจของเรา",
  boothTitle: "บูธถ่ายรูปนักสืบ",
  maxItems: 15,                // FIFO
  shots: 4,                    // จำนวนช็อตต่อ 1 รอบ
  countdown: 3,                // วินาทีต่อช็อต
  mirrorPreview: true          // กลับซ้ายขวาเฉพาะภาพตัวอย่าง (ไฟล์ที่ได้ไม่กลับด้าน)
};
