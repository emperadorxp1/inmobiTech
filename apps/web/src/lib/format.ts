const number = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });

export const meters = (value: number) => `${number.format(value)} m`;
export const squareMeters = (value: number) => `${number.format(value)} m²`;
