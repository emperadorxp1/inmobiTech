const number = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });

const whole = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });
const SYMBOL = { PEN: "S/", USD: "US$" };

/** Con espacio duro, para que el símbolo no se separe de la cifra. */
export const money = (amount: number, currency: keyof typeof SYMBOL) =>
  `${SYMBOL[currency]}\u00a0${whole.format(amount)}`;
/** Un dato por aclarar se nombra igual en todas partes. */
export const placeName = (name: string, uncertain?: boolean) => (uncertain ? `${name} (por aclarar)` : name);
export const streetName = (name: string) => name.replace("Pje.", "Pasaje");
export const meters = (value: number) => `${number.format(value)}\u00a0m`;
export const squareMeters = (value: number) => `${number.format(value)}\u00a0m²`;
