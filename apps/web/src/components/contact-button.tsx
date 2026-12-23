import { Button } from "@/components/ui/button";

export function ContactButton({ projectName, className }: { projectName: string; className?: string }) {
  const number = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.replace(/\D/g, "");
  if (!number) {
    return <Button className={className} disabled>Escribir por WhatsApp</Button>;
  }
  const text = encodeURIComponent(`Hola, me interesa ${projectName}.`);
  return (
    <Button asChild className={className}>
      <a href={`https://wa.me/${number}?text=${text}`} target="_blank" rel="noreferrer">
        Escribir por WhatsApp
      </a>
    </Button>
  );
}
