export const validation = {
  email(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || "") ? "" : "Enter a valid email address.";
  },
  password(value) {
    return (value || "").length >= 8 ? "" : "Password must be at least 8 characters.";
  },
  mobile(value) {
    return /^[6-9]\d{9}$/.test(value || "") ? "" : "Enter a valid 10-digit Indian mobile number.";
  },
};
