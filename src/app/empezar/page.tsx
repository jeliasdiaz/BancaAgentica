import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnDemoNotice } from "@/components/demo-account";
import { PageShell } from "@/components/page-shell";
import { ProfileQuiz } from "@/components/profile-quiz";
import { Skeleton } from "@/components/ui";
import type { TemplateId } from "@/domain/engine/rules";
import { rulesFromTemplate, TEMPLATES } from "@/domain/engine/templates";
import { describeRules, type RuleLine } from "@/lib/mandate-rules";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /empezar: a four-question profile test (src/domain/personas, PR #82) that proposes a template.
// The rules shown are the template's own, in plain language; choosing it goes through the same
// action as /mandato (chooseTemplate), which only works where this browser may decide.

export const metadata: Metadata = { title: "Empezar · Mandatos para Belo" };

// Any fixed date: the expiry is not one of the lines describeRules() shows.
const RULES_DATE = new Date(0);
const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[];

export default function StartPage() {
  return (
    <PageShell
      step="Paso 1 de 3"
      title="Elige tus reglas"
      lead="Cuatro preguntas sobre cómo usas tu plata, una por pantalla. Al final te decimos tu nivel: qué hace tu agente solo y qué te tiene que preguntar. Nada cambia hasta que tú lo elijas."
    >
      <Suspense fallback={<QuizSkeleton />}>
        <QuizContent />
      </Suspense>
    </PageShell>
  );
}

async function QuizContent() {
  const { accountId, canDecide } = await currentAccount();
  const { account, mandate } = await getServices().getAccountOverview(accountId);
  const templateNames = Object.fromEntries(TEMPLATE_IDS.map((id) => [id, TEMPLATES[id].name])) as Record<TemplateId, string>;
  const rulesByTemplate = Object.fromEntries(
    TEMPLATE_IDS.map((id) => [id, describeRules(rulesFromTemplate(id, RULES_DATE), account.baseCurrency)]),
  ) as Record<TemplateId, RuleLine[]>;

  return (
    <ProfileQuiz
      canDecide={canDecide}
      currentTemplate={mandate.status === "revoked" ? null : mandate.template}
      templateNames={templateNames}
      rulesByTemplate={rulesByTemplate}
      readOnlyNotice={<OwnDemoNotice why="Para usar este nivel, crea tu cuenta de prueba: tus respuestas se quedan." />}
    />
  );
}

function QuizSkeleton() {
  return (
    <div className="mt-6" aria-busy="true" aria-label="Cargando el test">
      <Skeleton className="h-2 w-full rounded-full" />
      <Skeleton className="mx-auto mt-6 size-32" />
      <Skeleton className="mt-6 h-7 w-3/4" />
      <Skeleton className="mt-4 h-14 w-full rounded-xl" />
      <Skeleton className="mt-2 h-14 w-full rounded-xl" />
      <Skeleton className="mt-2 h-14 w-full rounded-xl" />
    </div>
  );
}
