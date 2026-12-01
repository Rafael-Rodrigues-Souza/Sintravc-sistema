import {
  Briefcase,
  Bus,
  Eye,
  FileText,
  GraduationCap,
  HeartPulse,
  Pill,
  Scale,
  Scissors,
  Smile,
  Stethoscope,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { IconeDeServico } from "@/lib/servicos/regras";

/** O componente de cada ícone da lista fechada (`ICONES_DE_SERVICO`, E66). */
const ICONES: Record<IconeDeServico, LucideIcon> = {
  Scale,
  Stethoscope,
  Scissors,
  Bus,
  HeartPulse,
  Smile,
  Eye,
  Pill,
  FileText,
  GraduationCap,
  Briefcase,
  Users,
};

/** O ícone do serviço, no painel e no site. É decorativo: o nome do serviço vem ao lado. */
export function IconeDoServico({ nome, className }: { nome: IconeDeServico; className?: string }) {
  const Icone = ICONES[nome] ?? Briefcase;
  return <Icone aria-hidden className={className} />;
}
