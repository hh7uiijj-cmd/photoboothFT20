// ===== แก้ค่าในไฟล์นี้ไฟล์เดียว =====
export const CONFIG = {
  // วาง firebaseConfig จาก Firebase Console (ถ้า apiKey ว่าง = โหมดทดลอง เก็บรูปในเครื่องนี้)
  firebase: {
    apiKey: "AIzaSyARUJlVMx3nFX24OTNApRpiNolgovRoojA",
    authDomain: "photoboothft20.firebaseapp.com",
    projectId: "photoboothft20",
    storageBucket: "photoboothft20.firebasestorage.app",
    messagingSenderId: "1060234449005",
    appId: "1:1060234449005:web:2ff7ef7da66db801836f64"
  },
  fanpageUrl: "https://www.facebook.com/profile.php?id=100078993914143",              // เช่น "https://www.facebook.com/ชื่อเพจ"
  fanpageName: "แฟนเพจของเรา",
  boothTitle: "บูธถ่ายรูปนักสืบ",
  maxItems: 15,                // FIFO
  shots: 4,                    // จำนวนช็อตต่อ 1 รอบ
  countdown: 3,                // วินาทีต่อช็อต
  mirrorPreview: true          // แสดงกล้องแบบกระจก และรูปที่ได้ออกมาตรงกับที่เห็นบนจอ
};
