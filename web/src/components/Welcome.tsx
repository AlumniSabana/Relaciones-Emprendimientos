import { useEffect, useState } from "react";

const SEEN_KEY = "welcome-seen-v1";

/** Si la persona pidió no ver las instrucciones al iniciar. */
export function welcomeSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** Qué tarjeta se muestra: al iniciar "how" (¿Cómo funciona?); cada botón de la barra lateral abre la suya. */
export type Guide = "what" | "how";

const WHAT: [string, string][] = [
  ["Cada punto es un emprendimiento.", "Consulta su información y accede a su página web."],
  [
    "Las líneas muestran afinidades.",
    "Una línea continua conecta empresas con ofertas similares; una punteada, empresas que comparten sector.",
  ],
  ["Encuentra posibles conexiones de negocio:", "proveedores, clientes y aliados para tu emprendimiento."],
];

const HOW: [string, string][] = [
  ["Explora el mapa.", "Arrastra para desplazarte y usa la rueda del ratón para acercar o alejar."],
  [
    "Conoce un emprendimiento.",
    "Haz clic en un punto para abrir su tarjeta y resaltar empresas similares. Desde allí puedes filtrar sus conexiones por cercanía o tamaño.",
  ],
  [
    "Explora por sector.",
    "Selecciona un sector en la barra izquierda para resaltar sus empresas. Haz clic de nuevo para quitar la selección.",
  ],
  [
    "Busca y filtra.",
    "Escribe un nombre, sector o palabra clave. Los resultados priorizan empresas con información más completa. También puedes filtrar el mapa por departamento, ciudad o tamaño.",
  ],
  [
    "Pregúntale al asistente.",
    "Escribe lo que necesitas, por ejemplo: “Emprendimientos de Cajicá que ofrezcan pastelería”. La IA resaltará las coincidencias; verifica la información antes de contactar.",
  ],
  [
    "Descubre matches.",
    "Selecciona tu empresa y revisa las conexiones sugeridas. Indica “Me interesa” o “Pasar” en cada propuesta.",
  ],
];

interface Props {
  guide: Guide;
  onClose: () => void;
}

/** Ventana de instrucciones, una tarjeta a la vez: se abre al iniciar y desde los botones del final de la barra lateral. */
export default function Welcome({ guide, onClose }: Props) {
  const [dontShow, setDontShow] = useState(welcomeSeen());

  const close = () => {
    try {
      if (dontShow) localStorage.setItem(SEEN_KEY, "1");
      else localStorage.removeItem(SEEN_KEY);
    } catch {
      /* sin almacenamiento: se vuelve a mostrar la próxima vez */
    }
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="welcome-backdrop" onClick={close}>
      <div
        className="welcome"
        role="dialog"
        aria-modal="true"
        aria-label="Guía de uso de Emprendedores Alumni"
        onClick={(e) => e.stopPropagation()}
      >
        {guide === "what" ? (
          <section className="welcome-card" aria-labelledby="guide-what">
            <h2 id="guide-what">¿Qué encontrarás?</h2>
            <p>
              Explora una red de emprendimientos de graduados de la Universidad de La Sabana y descubre oportunidades
              para conectar.
            </p>
            <ul>
              {WHAT.map(([lead, text]) => (
                <li key={lead}>
                  <strong>{lead}</strong> {text}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="welcome-card" aria-labelledby="guide-how">
            <h2 id="guide-how">¿Cómo funciona?</h2>
            <ol>
              {HOW.map(([lead, text]) => (
                <li key={lead}>
                  <strong>{lead}</strong> {text}
                </li>
              ))}
            </ol>
          </section>
        )}
        <footer>
          <label>
            <input type="checkbox" checked={dontShow} onChange={(e) => setDontShow(e.target.checked)} />
            No mostrar al iniciar
          </label>
          <button type="button" autoFocus onClick={close}>
            Entendido, empezar →
          </button>
        </footer>
        <p className="reopen">
          Puedes volver a abrir estas guías con “¿Qué encontrarás?” y “¿Cómo funciona?”, al final de la barra izquierda.
        </p>
      </div>
    </div>
  );
}
