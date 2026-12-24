import { describe, expect, it } from "vitest";

import {
  bookingDue,
  groupRequestedSeats,
  nearestPayUntil,
  passengerView,
} from "@/lib/domain/booking-view";
import type { Booking, BookingPassenger } from "@/lib/domain/public-types";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AVANT = new Date("2030-03-10T12:00:00Z");
const APRES = new Date("2030-03-13T12:00:00Z");

const voyage = {
  id: id(1),
  legacy_id: null,
  bus_label: "Bus 1",
  bus_number: 1,
  origin: "Ziguinchor" as const,
  departure_at: "2030-03-12T19:30:00Z",
  boarding_time: "17:30",
  registration_closes_at: "2030-03-12T15:30:00Z",
  deposit_deadline: "2030-03-12T18:30:00Z",
  balance_deadline: "2030-03-12T18:30:00Z",
  capacity: 16,
  deposit_amount: 1500,
  payment_window_minutes: 5,
  free_seats: 10,
  min_fare: 8000,
  deleted: false,
};

const fiche = (over: Partial<BookingPassenger> = {}): BookingPassenger => ({
  id: id(100),
  legacy_id: null,
  full_name: "Awa Diop",
  phone: "771234567",
  status: "awaiting_payment",
  state: "awaiting_payment",
  price: 8000,
  credit: 0,
  paid_amount: 0,
  requested_seat: null,
  seat_no: null,
  pay_until: "2030-03-10T12:05:00Z",
  balance_deadline: voyage.balance_deadline,
  boarded_at: null,
  stop: { id: id(11), name: "Kaolack", position: 1 },
  boarding_point: { id: id(21), name: "ENTRE-PAVILLON ABC" },
  has_pending_declaration: false,
  trip: voyage,
  ...over,
});

const reservation = (passengers: BookingPassenger[], plan: Booking["payment_plan"] = "full") =>
  ({
    booking_id: id(500),
    booker_name: "Awa Diop",
    booker_phone: "771234567",
    payment_method: "wave",
    payment_plan: plan,
    created_at: "2030-03-10T12:00:00Z",
    passengers,
    seat_maps: {},
  }) satisfies Booking;

describe("passengerView", () => {
  it("en attente de paiement : montant, compte à rebours, signalement, choix du siège", () => {
    const v = passengerView(fiche(), "deposit", AVANT);
    expect(v).toMatchObject({
      dueNow: 1500,
      balance: 8000,
      showPayCountdown: true,
      canDeclare: true,
      canChooseSeat: true,
      ticketReady: false,
    });
    expect(v.notice?.text).toMatch(/Aucune place n'est bloquée/);
    expect(passengerView(fiche(), "full", AVANT).dueNow).toBe(8000);
  });

  it("acompte confirmé : le solde est dû avant l'échéance", () => {
    const v = passengerView(
      fiche({ status: "deposit_confirmed", state: "seated", paid_amount: 1500, seat_no: 4 }),
      "deposit",
      AVANT,
    );
    expect(v).toMatchObject({ dueNow: 6500, showBalanceDeadline: true, canDeclare: true });
  });

  it("payé avec place : billet prêt ; sans place : pas de billet", () => {
    const paye = { status: "paid_confirmed" as const, state: "seated" as const, paid_amount: 8000 };
    expect(passengerView(fiche({ ...paye, seat_no: 7 }), "full", AVANT).ticketReady).toBe(true);
    expect(passengerView(fiche(paye), "full", AVANT).ticketReady).toBe(false);
  });

  it("après le départ ou l'embarquement : plus de changement de siège", () => {
    const paye = fiche({
      status: "paid_confirmed",
      state: "seated",
      paid_amount: 8000,
      seat_no: 7,
    });
    expect(passengerView(paye, "full", APRES).canChooseSeat).toBe(false);
    const embarque = { ...paye, boarded_at: "2030-03-12T18:00:00Z" };
    expect(passengerView(embarque, "full", AVANT).canChooseSeat).toBe(false);
  });

  it("délai expiré : signalement possible tant que le bus n'est pas parti", () => {
    const f = fiche({ status: "expired" });
    expect(passengerView(f, "full", AVANT)).toMatchObject({ canDeclare: true, dueNow: 0 });
    expect(passengerView(f, "full", APRES).canDeclare).toBe(false);
  });

  it("paiement à vérifier, liste d'attente, payé sans place : rien à payer", () => {
    for (const status of ["payment_to_verify", "waitlisted", "paid_no_seat"] as const) {
      const v = passengerView(fiche({ status }), "full", AVANT);
      expect(v.dueNow).toBe(0);
      expect(v.showPayCountdown).toBe(false);
      expect(v.notice?.text).toMatch(/ne payez pas/i);
    }
  });

  it("voyage retiré : message d'erreur, aucune action", () => {
    const v = passengerView(fiche({ trip: { ...voyage, deleted: true } }), "full", AVANT);
    expect(v).toMatchObject({ dueNow: 0, canDeclare: false, canChooseSeat: false });
    expect(v.notice?.tone).toBe("error");
  });
});

describe("réservation", () => {
  it("bookingDue additionne les montants à verser maintenant", () => {
    const b = reservation(
      [fiche(), fiche({ id: id(101), status: "waitlisted" }), fiche({ id: id(102) })],
      "deposit",
    );
    expect(bookingDue(b, AVANT)).toEqual({ method: "wave", total: 3000 });
    expect(bookingDue(reservation([fiche({ status: "cancelled" })]), AVANT)).toBeNull();
  });

  it("nearestPayUntil retient la fin de délai la plus proche", () => {
    const b = reservation([
      fiche({ pay_until: "2030-03-10T12:05:00Z" }),
      fiche({ id: id(101), pay_until: "2030-03-10T12:03:00Z" }),
      fiche({ id: id(102), status: "expired", pay_until: "2030-03-10T12:01:00Z" }),
    ]);
    expect(nearestPayUntil(b)?.toISOString()).toBe("2030-03-10T12:03:00.000Z");
    expect(nearestPayUntil(reservation([fiche({ status: "waitlisted" })]))).toBeNull();
  });

  it("groupRequestedSeats : sièges demandés par les autres fiches du même voyage", () => {
    const b = reservation([
      fiche({ requested_seat: 3 }),
      fiche({ id: id(101), requested_seat: 4 }),
      fiche({ id: id(102), requested_seat: 5, status: "expired" }),
      fiche({ id: id(103), requested_seat: 6, trip: { ...voyage, id: id(2) } }),
    ]);
    expect(groupRequestedSeats(b, id(100))).toEqual([4]);
    expect(groupRequestedSeats(b, "inconnu")).toEqual([]);
  });
});
