// Ce que « Mes billets » et la page de paiement affichent d'une réservation.
import { describe, expect, it } from "vitest";

import type { MyBooking, MyPassenger } from "@/lib/domain/booking-types";
import { wavePaymentUrl } from "@/lib/domain/amounts";
import { bookingStatus, isCurrent, liveStatus, pendingPayment } from "@/lib/domain/booking-view";

const MAINTENANT = new Date("2030-03-10T12:00:00Z");
const DANS_1H = "2030-03-10T13:00:00Z";
const IL_Y_A_1H = "2030-03-10T11:00:00Z";

const passager = (over: Partial<MyPassenger> = {}) =>
  ({
    status: "pending",
    expires_at: DANS_1H,
    price: 8500,
    deposit: 1500,
    trip: { departure_at: "2030-03-12T19:30:00Z", payment_url: "https://exemple.test/payer" },
    ...over,
  }) as MyPassenger;
const reservation = (...passengers: MyPassenger[]) =>
  ({ passengers, pay_deposit: false }) as MyBooking;

describe("liveStatus", () => {
  it("une attente dont l'heure est passée devient « expirée », même sans réseau", () => {
    expect(liveStatus(passager(), MAINTENANT)).toBe("pending");
    expect(liveStatus(passager({ expires_at: IL_Y_A_1H }), MAINTENANT)).toBe("expired");
    // À l'heure limite exacte, la place est déjà libre (même règle dans la base).
    expect(liveStatus(passager({ expires_at: MAINTENANT.toISOString() }), MAINTENANT)).toBe(
      "expired",
    );
  });

  it("un passager validé ne redevient jamais « expiré »", () => {
    const p = passager({ status: "confirmed", expires_at: IL_Y_A_1H });
    expect(liveStatus(p, MAINTENANT)).toBe("confirmed");
  });
});

describe("bookingStatus", () => {
  it("le statut le plus utile du groupe l'emporte", () => {
    const b = reservation(passager({ status: "refused" }), passager({ status: "confirmed" }));
    expect(bookingStatus(b, MAINTENANT)).toBe("confirmed");
    expect(bookingStatus(reservation(...b.passengers, passager()), MAINTENANT)).toBe("pending");
  });
});

describe("pendingPayment", () => {
  it("additionne le tarif des seuls passagers en attente", () => {
    const b = reservation(passager(), passager(), passager({ status: "cancelled" }));
    expect(pendingPayment(b, MAINTENANT)).toEqual({
      amount: 17000,
      until: new Date(DANS_1H),
      url: "https://exemple.test/payer",
    });
    // Réservation faite avec un acompte, avant sa suppression : même montant qu'annoncé.
    expect(pendingPayment({ ...b, pay_deposit: true }, MAINTENANT)!.amount).toBe(3000);
  });

  it("plus rien à payer après l'heure limite ou la validation", () => {
    expect(pendingPayment(reservation(passager({ expires_at: IL_Y_A_1H })), MAINTENANT)).toBeNull();
    expect(pendingPayment(reservation(passager({ status: "confirmed" })), MAINTENANT)).toBeNull();
  });
});

it("le montant s'écrit à la fin du lien Wave", () => {
  expect(wavePaymentUrl("https://pay.wave.com/m/M_TEST/c/sn/", 8000)).toBe(
    "https://pay.wave.com/m/M_TEST/c/sn/?amount=8000",
  );
});

describe("isCurrent", () => {
  it("reste en cours jusqu'au lendemain du départ, sauf si elle est annulée", () => {
    const b = reservation(passager({ status: "confirmed" }));
    expect(isCurrent(b, MAINTENANT)).toBe(true);
    expect(isCurrent(b, new Date("2030-03-13T19:00:00Z"))).toBe(true);
    expect(isCurrent(b, new Date("2030-03-13T20:00:00Z"))).toBe(false);
    expect(isCurrent(reservation(passager({ status: "cancelled" })), MAINTENANT)).toBe(false);
  });
});
