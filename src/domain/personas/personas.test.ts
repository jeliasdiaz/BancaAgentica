import { describe, expect, it } from "vitest";
import { TEMPLATES } from "@/domain/engine/templates";
import { PERSONAS, QUIZ, scoreQuiz, type PersonaId } from "./personas";

describe("perfiles", () => {
  it("cada perfil apunta a una plantilla que existe en el motor", () => {
    for (const persona of Object.values(PERSONAS)) expect(TEMPLATES[persona.template]).toBeDefined();
  });

  it("cada opción del test da puntos solo a perfiles que existen", () => {
    const ids = new Set(Object.keys(PERSONAS));
    for (const q of QUIZ) for (const o of q.options) for (const id of Object.keys(o.points)) expect(ids.has(id)).toBe(true);
  });

  it("todo perfil se puede obtener con alguna combinación de respuestas", () => {
    const reached = new Set<PersonaId>();
    const walk = (i: number, answers: Record<string, string>) => {
      if (i === QUIZ.length) return void reached.add(scoreQuiz(answers).persona.id);
      for (const o of QUIZ[i].options) walk(i + 1, { ...answers, [QUIZ[i].id]: o.id });
    };
    walk(0, {});
    expect([...reached].sort()).toEqual(Object.keys(PERSONAS).sort());
  });
});

describe("scoreQuiz", () => {
  it("el freelancer de la demo: cobra del exterior y paga su vida", () => {
    const r = scoreQuiz({ ingreso: "exterior", salida: "vida", proximo: "igual", confianza: "fijos" });
    expect(r.persona.id).toBe("freelancer");
    expect(r.persona.template).toBe("freelancer");
  });

  it("el hincha que se va al Mundial sale Viajero con la plantilla Escudo", () => {
    const r = scoreQuiz({ ingreso: "sueldo", salida: "viajes", proximo: "viaje", confianza: "chico" });
    expect(r.persona.id).toBe("viajero");
    expect(r.persona.template).toBe("escudo");
  });

  it("quien manda plata a su familia sale Familia a distancia", () => {
    expect(scoreQuiz({ ingreso: "sueldo", salida: "familia", proximo: "igual", confianza: "fijos" }).persona.id).toBe("familia_distancia");
  });

  it("quien no deja salir nada sin preguntar y ahorra sale Ahorrador (Bóveda)", () => {
    const r = scoreQuiz({ ingreso: "sueldo", salida: "vida", proximo: "meta", confianza: "nada" });
    expect(r.persona.id).toBe("ahorrador");
    expect(r.persona.template).toBe("boveda");
  });

  it("estudiante y comerciante", () => {
    expect(scoreQuiz({ ingreso: "mesada", salida: "vida", proximo: "semestre", confianza: "chico" }).persona.id).toBe("estudiante");
    expect(scoreQuiz({ ingreso: "clientes", salida: "proveedores", proximo: "igual", confianza: "chico" }).persona.id).toBe("comerciante");
  });

  it("sin respuestas o con respuestas inventadas propone Gasto diario", () => {
    expect(scoreQuiz({}).persona.id).toBe("gasto_diario");
    expect(scoreQuiz({ ingreso: "loteria", otra: "x" }).persona.id).toBe("gasto_diario");
  });

  it("es determinista: mismas respuestas, mismo perfil y mismos puntos", () => {
    const a = { ingreso: "exterior", salida: "viajes", proximo: "viaje", confianza: "fijos" };
    expect(scoreQuiz(a)).toEqual(scoreQuiz({ ...a }));
  });
});
