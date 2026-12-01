import { fireEvent, render, screen } from "@testing-library/react";
import App from "../App";

const dialog = () => screen.queryByRole("dialog", { name: "Guía de uso de Emprendedores Alumni" });
const what = () => screen.queryByRole("heading", { name: "¿Qué encontrarás?" });
const how = () => screen.queryByRole("heading", { name: "¿Cómo funciona?" });
const start = () => screen.getByRole("button", { name: "Entendido, empezar →" });
const whatButton = () => screen.getByRole("button", { name: "¿Qué encontrarás?" });
const howButton = () => screen.getByRole("button", { name: "¿Cómo funciona?" });

describe("Welcome guide", () => {
  beforeEach(() => localStorage.clear());

  it("opens before the graph on a first visit with only the ¿Cómo funciona? card", () => {
    render(<App />);
    expect(dialog()).toBeInTheDocument();
    expect(how()).toBeInTheDocument();
    expect(what()).toBeNull();
    expect(how()!.closest("section")!.querySelectorAll("li")).toHaveLength(6); // los seis pasos
  });

  it("opens the ¿Qué encontrarás? card from its own button, with its intro and three points", () => {
    render(<App />);
    fireEvent.click(start());
    fireEvent.click(whatButton());
    expect(screen.getByText(/Explora una red de emprendimientos de graduados/)).toBeInTheDocument();
    expect(what()!.closest("section")!.querySelectorAll("li")).toHaveLength(3);
  });

  it("writes every question with its opening and closing marks, in both cards", () => {
    render(<App />);
    for (const open of [
      () => {},
      () => {
        fireEvent.click(start());
        fireEvent.click(whatButton());
      },
    ]) {
      open();
      const text = dialog()!.textContent!;
      expect((text.match(/\?/g) ?? []).length).toBe((text.match(/¿/g) ?? []).length);
    }
  });

  it("uses typographic quotes for the example and the two options", () => {
    render(<App />);
    const text = dialog()!.textContent!;
    expect(text).toContain("“Emprendimientos de Cajicá que ofrezcan pastelería”");
    expect(text).toContain("“Me interesa” o “Pasar”");
    expect(text).not.toContain('"');
  });

  it("closes with the button, with Escape or by clicking outside", () => {
    render(<App />);
    fireEvent.click(start());
    expect(dialog()).toBeNull();

    fireEvent.click(howButton());
    expect(dialog()).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(dialog()).toBeNull();

    fireEvent.click(whatButton());
    fireEvent.click(dialog()!.parentElement!); // el fondo oscuro
    expect(dialog()).toBeNull();
  });

  it("has one button per card at the end of the sidebar, and each opens only its card", () => {
    render(<App />);
    fireEvent.click(start());
    const sidebar = screen.getByRole("region", { name: "Búsqueda y sectores" });
    const buttons = [whatButton(), howButton()];
    expect(sidebar.lastElementChild).toBe(buttons[0].parentElement);
    expect([...sidebar.lastElementChild!.children]).toEqual(buttons);

    fireEvent.click(buttons[0]);
    expect(what()).toBeInTheDocument();
    expect(how()).toBeNull();
    fireEvent.click(start());

    fireEvent.click(buttons[1]);
    expect(how()).toBeInTheDocument();
    expect(what()).toBeNull();
  });

  it("stays closed on the next visit only if the person asked not to see it at start", () => {
    const first = render(<App />);
    fireEvent.click(start());
    first.unmount();
    render(<App />);
    expect(dialog()).toBeInTheDocument(); // sin marcar la casilla, vuelve a abrirse

    fireEvent.click(screen.getByLabelText("No mostrar al iniciar"));
    fireEvent.click(start());
    const again = render(<App />);
    expect(dialog()).toBeNull();
    again.unmount();
  });

  it("still opens (without remembering anything) if the browser blocks storage", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    render(<App />);
    expect(dialog()).toBeInTheDocument();
    spy.mockRestore();
  });
});
