export function internationalPhone(phone: string | null | undefined) {
  const value = (phone ?? "").replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}

export function reminderLinks(phone: string | null | undefined, message: string) {
  const number = internationalPhone(phone);
  if (!number || !message.trim()) return null;
  return {
    whatsapp: `https://wa.me/${number.slice(1)}?text=${encodeURIComponent(message)}`,
    sms: `sms:${number}?body=${encodeURIComponent(message)}`,
  };
}
