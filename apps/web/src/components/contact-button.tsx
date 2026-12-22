import { Button } from "@/components/ui/button";

export function ContactButton({ projectName }: { projectName: string }) {
  const number = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.replace(/\D/g, "");
  if (!number) {
    return <Button variant="outline" disabled>Contacto por configurar</Button>;
  }
  const text = encodeURIComponent(`Hola, me interesa ${projectName}.`);
  return (
    <Button asChild variant="outline">
      <a href={`https://wa.me/${number}?text=${text}`} target="_blank" rel="noreferrer">
        Consultar por WhatsApp
      </a>
    </Button>
  );
}
