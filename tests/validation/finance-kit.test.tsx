// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Trash2, Star } from "lucide-react";
import type { CardNetwork } from "@/lib/types";
import { cardNetworkLabels } from "@/lib/validation/card";
import { BrandLogo } from "@/components/brand/brand-logo";
import { BankMark } from "@/components/cards/bank-mark";
import { CardBack } from "@/components/cards/card-back";
import { CardNetworkMark } from "@/components/cards/card-network-mark";
import { PaymentCard } from "@/components/cards/payment-card";
import { AccountBack } from "@/components/finance/account-back";
import { AccountDetail, AccountDetailHeader } from "@/components/finance/account-detail";
import { CustomFieldsBlock } from "@/components/finance/custom-fields-block";
import { FaceHeader, FaceShell } from "@/components/finance/face-shell";
import { FlipCard, type FlipReveal } from "@/components/finance/flip-card";
import { ItemActionsMenu } from "@/components/finance/item-actions-menu";
import { customFieldSpecs } from "@/components/finance/field-list";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollTo ??= () => undefined;
});

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

function render(node: React.ReactNode) {
  act(() => root.render(node));
}

const card = {
  bank: "hdfc" as const,
  bankName: "HDFC Bank",
  holder: "A Person",
  number: "4111111111111111",
  expiry: "12/30",
  network: "visa" as const,
  tier: "Platinum",
  contactless: true,
};

describe("BrandLogo and BankMark", () => {
  it("draws the real mark for banks simple-icons has and a monogram for the rest", () => {
    render(
      <>
        <BrandLogo source={{ bank: "hdfc" }} tone="face" />
        <BrandLogo source={{ bank: "sbi" }} tone="face" />
        <BrandLogo source={{ bank: "other", bankName: "Cooperative Credit Society" }} />
      </>
    );
    const logos = [...host.querySelectorAll<HTMLElement>("[data-logo]")];
    expect(logos.map((logo) => logo.dataset.logo)).toEqual(["hdfc", "monogram", "monogram"]);
    expect(logos[0].querySelector("svg path")?.getAttribute("d")?.length).toBeGreaterThan(20);
    expect(logos[1].textContent).toBe("S");
    expect(logos[2].textContent).toBe("CC");
  });

  it("uses one size and position for every logo on a face", () => {
    render(
      <>
        <FaceHeader bank="hdfc" title="A" />
        <FaceHeader bank="kotak" title="B" />
        <FaceHeader bank="other" bankName="Zed" title="C" />
      </>
    );
    const classes = [...host.querySelectorAll("[data-logo]")].map((logo) => logo.className);
    expect(new Set(classes).size).toBe(1);
    expect(classes[0]).toContain("size-10");
  });

  it("is decorative unless it is given a label", () => {
    render(
      <>
        <BrandLogo source={{ url: "github.com" }} />
        <BrandLogo source={{ url: "github.com" }} label="GitHub" />
      </>
    );
    const [plain, labelled] = [...host.querySelectorAll("[data-logo]")];
    expect(plain.getAttribute("aria-hidden")).toBe("true");
    expect(labelled.getAttribute("role")).toBe("img");
    expect(labelled.getAttribute("aria-label")).toBe("GitHub");
  });

  it("never carries inline styles or hex colours", () => {
    render(<BrandLogo source={{ url: "instagram.com" }} tone="tint" />);
    expect(host.innerHTML).not.toMatch(/style=|#[0-9a-f]{6}/i);
  });

  it("keeps BankMark decorative and tinted with the bank accent", () => {
    render(<BankMark bank="hdfc" size="sm" className="size-5" />);
    const mark = host.firstElementChild as HTMLElement;
    expect(mark.getAttribute("aria-hidden")).toBe("true");
    expect(mark.className).toContain("text-bank-hdfc");
    expect(mark.className).toContain("size-5");
  });
});

describe("CardNetworkMark", () => {
  it.each(Object.keys(cardNetworkLabels) as CardNetwork[])("labels %s", (network) => {
    render(<CardNetworkMark network={network} />);
    const mark = host.querySelector("[role=img]");
    expect(mark?.getAttribute("aria-label")).toBe(cardNetworkLabels[network]);
    const typeset = network === "rupay" || network === "unionpay";
    expect(Boolean(mark?.querySelector("svg path"))).toBe(!typeset);
  });
});

describe("FaceShell and PaymentCard", () => {
  it("tints the face by bank and keeps the card aspect", () => {
    render(<FaceShell bank="idfc" data-testid="face" />);
    const face = host.firstElementChild as HTMLElement;
    expect(face.className).toContain("bg-face-idfc");
    expect(face.className).toContain("aspect-[1.586/1]");
    expect(face.className).toContain("rounded-2xl");
    expect(face.querySelector("span[aria-hidden]")).not.toBeNull();
  });

  it("renders as a span inside a button-like parent and skips the sheen on the back", () => {
    render(
      <>
        <FaceShell as="span" bank="hdfc" />
        <FaceShell side="back" bank="hdfc" />
      </>
    );
    expect(host.children[0].tagName).toBe("SPAN");
    expect(host.children[1].querySelector("span[aria-hidden]")).toBeNull();
  });

  it("puts the bank logo, name, number and network on the debit and credit face", () => {
    render(<PaymentCard card={card} kind="Credit" />);
    expect(host.querySelector("[data-logo=hdfc]")).not.toBeNull();
    expect(host.textContent).toContain("HDFC Bank");
    expect(host.textContent).toContain("Platinum · Credit");
    expect(host.textContent).toContain("•••• •••• •••• 1111");
    expect(host.querySelector("[role=img][aria-label=Visa]")).not.toBeNull();
  });

  it("shows the whole number when revealed", () => {
    render(<PaymentCard card={card} revealed />);
    expect(host.textContent).toContain("4111 1111 1111 1111");
  });
});

describe("card and account backs", () => {
  it("shows the card number, keeps CVV behind a second tap, and flips back on Escape", () => {
    const onFlipBack = vi.fn();
    render(<CardBack face={card} details={{ number: card.number, expiry: "12/30", cvv: "123", pin: "" }} onFlipBack={onFlipBack} />);
    const back = host.querySelector("[role=group]") as HTMLElement;
    expect(back.getAttribute("aria-label")).toBe("HDFC Bank card details");
    expect(back.textContent).toContain("4111 1111 1111 1111");
    expect(back.textContent).not.toContain("123");
    expect(back.textContent).toContain("Not saved");
    expect(document.activeElement).toBe(back);
    const showCvv = [...back.querySelectorAll("button")].find((el) => el.textContent?.startsWith("Show CVV"))!;
    act(() => showCvv.click());
    expect(back.textContent).toContain("123");
    expect(document.activeElement?.textContent).toContain("Copy CVV");
    act(() => {
      back.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onFlipBack).toHaveBeenCalledTimes(1);
    act(() => (host.querySelector("[aria-label='Hide card details']") as HTMLElement).click());
    expect(onFlipBack).toHaveBeenCalledTimes(2);
  });

  it("shows account information, not card secrets, on a bank account back", () => {
    const onFlipBack = vi.fn();
    render(
      <AccountBack face={{ bank: "icici", bankName: "ICICI Bank" }} details={{ accountNumber: "123456789012", ifsc: "ICIC0000001", upiId: "" }} onFlipBack={onFlipBack} />
    );
    const back = host.querySelector("[role=group]") as HTMLElement;
    expect(back.getAttribute("aria-label")).toBe("ICICI Bank account details");
    expect(back.textContent).toContain("1234 5678 9012");
    expect(back.textContent).toContain("ICIC0000001");
    expect(back.textContent).toContain("UPI ID");
    expect(back.textContent).not.toMatch(/CVV|PIN/);
    act(() => (host.querySelector("[aria-label='Hide account details']") as HTMLElement).click());
    expect(onFlipBack).toHaveBeenCalled();
  });
});

type Secrets = { secret: string };
const items = [
  { id: "a", name: "Alpha" },
  { id: "b", name: "Bravo" },
];

function stripWith(reveal: FlipReveal<Secrets>, selectedId: string, onSelect = vi.fn()) {
  return (
    <FlipCard
      items={items}
      selectedId={selectedId}
      onSelect={onSelect}
      getId={(item) => item.id}
      getLabel={(item) => item.name}
      label="Accounts"
      noun="Account"
      reveal={reveal}
      renderFront={(item) => <span>front {item.name}</span>}
      renderBack={(item, revealed, flipBack) => (
        <button type="button" data-testid="back" onClick={flipBack}>
          back {item.name} {revealed.secret}
        </button>
      )}
    />
  );
}

describe("FlipCard", () => {
  it("toggles the reveal when the selected card is tapped, and only selects otherwise", () => {
    const reveal: FlipReveal<Secrets> = { toggle: vi.fn(), hide: vi.fn(), flipBack: vi.fn() };
    const onSelect = vi.fn();
    render(stripWith(reveal, "a", onSelect));
    const tabs = host.querySelectorAll<HTMLElement>("[role=tab]");
    act(() => tabs[0].click());
    expect(reveal.toggle).toHaveBeenCalledWith("a");
    expect(onSelect).not.toHaveBeenCalled();
    act(() => tabs[1].click());
    expect(onSelect).toHaveBeenCalledWith("b");
    expect(reveal.hide).toHaveBeenCalled();
  });

  it("renders the back only for the selected card that is revealed", () => {
    const reveal: FlipReveal<Secrets> = { revealed: { id: "a", secret: "s3" }, toggle: vi.fn(), hide: vi.fn(), flipBack: vi.fn() };
    render(stripWith(reveal, "a"));
    expect(host.querySelectorAll("[data-testid=back]")).toHaveLength(1);
    expect(host.textContent).toContain("back Alpha s3");
    act(() => (host.querySelector("[data-testid=back]") as HTMLElement).click());
    expect(reveal.flipBack).toHaveBeenCalledWith("a");
  });

  it("says what activating the selected card does", () => {
    const hidden: FlipReveal<Secrets> = { toggle: vi.fn(), hide: vi.fn(), flipBack: vi.fn() };
    const labels = () => [...host.querySelectorAll("[role=tab]")].map((tab) => tab.getAttribute("aria-label"));
    render(stripWith(hidden, "a"));
    expect(labels()).toEqual(["Alpha, activate to show details", "Bravo"]);
    render(stripWith({ ...hidden, revealed: { id: "a", secret: "s3" } }, "a"));
    expect(labels()).toEqual(["Alpha, activate to hide details", "Bravo"]);
  });

  it("does not show a stale reveal on a card that is not selected", () => {
    const reveal: FlipReveal<Secrets> = { revealed: { id: "a", secret: "s3" }, toggle: vi.fn(), hide: vi.fn(), flipBack: vi.fn() };
    render(stripWith(reveal, "b"));
    expect(host.querySelector("[data-testid=back]")).toBeNull();
  });
});

describe("AccountDetail", () => {
  it("orders sections Overview, Information, Custom, Additional with no accordion", () => {
    render(
      <AccountDetail
        itemId="x"
        label="Test details"
        header={<AccountDetailHeader leading={<BankMark bank="hdfc" />} title="Salary" subtitle="Savings" />}
        sections={[
          { id: "additional", children: <p>extra</p> },
          { id: "custom", fields: customFieldSpecs([{ id: "1", label: "Branch code", value: "42" }]) },
          { id: "information", fields: [{ id: "n", label: "Account number", value: "1234", mono: true }] },
          { id: "overview", children: <p>balance</p> },
        ]}
      />
    );
    const panel = host.querySelector("[role=tabpanel]") as HTMLElement;
    expect(panel.getAttribute("aria-labelledby")).toBe("strip-tab-x");
    const headings = [...panel.querySelectorAll("h3")].map((heading) => heading.textContent);
    expect(headings).toEqual(["Overview", "Information", "Custom fields", "Additional"]);
    expect(panel.querySelector("h2")?.textContent).toBe("Salary");
    expect(panel.querySelector("[data-slot^=accordion], [data-state][data-orientation=vertical]")).toBeNull();
    expect(panel.textContent).toContain("Branch code");
  });

  it("omits empty sections and optional fields without a value", () => {
    render(
      <AccountDetail
        itemId="x"
        label="Test details"
        sections={[
          { id: "overview", children: <p>balance</p> },
          { id: "information", fields: [{ id: "a", label: "Nominee", optional: true }, { id: "b", label: "Holder", value: "A Person" }] },
          { id: "custom", fields: [] },
          { id: "additional" },
        ]}
      />
    );
    expect([...host.querySelectorAll("h3")].map((heading) => heading.textContent)).toEqual(["Overview", "Information"]);
    expect(host.textContent).toContain("Holder");
    expect(host.textContent).not.toContain("Nominee");
  });

  it("lets a field carry its own node, such as a masked value or a link", () => {
    render(<AccountDetail itemId="x" label="d" sections={[{ id: "information", fields: [{ id: "m", label: "Registered mobile", node: <a href="/emails-mobile?id=1">+91 99999 00000</a> }] }]} />);
    expect(host.querySelector("dt")?.textContent).toBe("Registered mobile");
    expect(host.querySelector("dd a")?.getAttribute("href")).toBe("/emails-mobile?id=1");
  });

  it("renders the standalone custom fields block only when there are fields", () => {
    render(<CustomFieldsBlock fields={[]} />);
    expect(host.innerHTML).toBe("");
    render(<CustomFieldsBlock fields={[{ id: "1", label: "Relationship manager", value: "Asha" }]} />);
    expect(host.textContent).toContain("Relationship manager");
  });
});

describe("ItemActionsMenu", () => {
  it("renders nothing when every action is hidden and labels the trigger otherwise", () => {
    render(<ItemActionsMenu actions={[{ id: "a", label: "A", icon: Star, onSelect: () => undefined, hidden: true }]} />);
    expect(host.innerHTML).toBe("");
    render(<ItemActionsMenu label="More actions for Salary" actions={[{ id: "d", label: "Delete", icon: Trash2, onSelect: () => undefined, destructive: true }]} />);
    expect(host.querySelector("button")?.getAttribute("aria-label")).toBe("More actions for Salary");
  });

  it("opens from the keyboard and separates destructive actions", () => {
    const onDelete = vi.fn();
    render(
      <ItemActionsMenu
        actions={[
          { id: "p", label: "Make primary", icon: Star, onSelect: () => undefined },
          { id: "d", label: "Delete account", icon: Trash2, onSelect: onDelete, destructive: true },
        ]}
      />
    );
    const trigger = host.querySelector("button") as HTMLElement;
    act(() => {
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const items = [...document.body.querySelectorAll("[role=menuitem]")];
    expect(items.map((item) => item.textContent)).toEqual(["Make primary", "Delete account"]);
    expect(document.body.querySelectorAll("[role=separator]")).toHaveLength(1);
  });
});
