/**
 * Unit tests for HealthyBuddy schemas, privacy scrubbing, matching score,
 * multi-buddy cap (10), 3-message pre-accept stranger cap, block isolation,
 * report+auto-block, and zero-PII DTO projection.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  BUDDY_MAX_ACCEPTED_CONNECTIONS,
  BUDDY_MAX_PRE_ACCEPT_MESSAGES,
  buddyProfileCreateSchema,
  bucketWeightZone,
} from "../schemas";
import {
  computeBuddyMatchScore,
  createOrUpsertBuddyProfile,
  discoverBuddies,
  getBuddyProfile,
  listBuddyMessages,
  reportAndBlockBuddy,
  resetOfflineBuddyStore,
  sendBuddyMessage,
  sendBuddyRequest,
  updateBuddyConnection,
} from "../service";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("HealthyBuddy schemas & privacy scrubbing", () => {
  it("buckets exact weights into privacy-safe 10 kg zones", () => {
    expect(bucketWeightZone(67)).toBe("60-69 kg");
    expect(bucketWeightZone(70)).toBe("70-79 kg");
    expect(bucketWeightZone(null)).toBe("60-69 kg");
  });

  it("rejects ASCII and Bengali BD phone numbers in handle and bio_short", () => {
    const base = {
      handle: "MirpurRunner",
      avatar_id: "bowl" as const,
      goal_type: "fat_loss" as const,
      weight_zone: "60-69 kg",
      age_confirmed: true as const,
    };

    expect(
      buddyProfileCreateSchema.safeParse({
        ...base,
        handle: "call01712345678",
      }).success
    ).toBe(false);

    expect(
      buddyProfileCreateSchema.safeParse({
        ...base,
        bio_short: "Text me at +880 1712-345678",
      }).success
    ).toBe(false);

    // Bengali digits ০-৯
    expect(
      buddyProfileCreateSchema.safeParse({
        ...base,
        bio_short: "আমার নম্বর ০১৭১২৩৪৫৬৭৮",
      }).success
    ).toBe(false);
  });

  it("rejects URLs and messaging links in handle and bio_short", () => {
    const base = {
      handle: "ChaLover_24",
      avatar_id: "tea_cup" as const,
      goal_type: "budget_clean" as const,
      weight_zone: "60-69 kg",
      age_confirmed: true as const,
    };

    expect(
      buddyProfileCreateSchema.safeParse({
        ...base,
        bio_short: "Join https://example.com/group",
      }).success
    ).toBe(false);

    expect(
      buddyProfileCreateSchema.safeParse({
        ...base,
        bio_short: "DM me on wa.me/8801712345678",
      }).success
    ).toBe(false);

    expect(
      buddyProfileCreateSchema.safeParse({
        ...base,
        bio_short: "Cutting 5 kg before Eid, lunch under 180 taka",
      }).success
    ).toBe(true);
  });

  it("requires 18+ age confirmation on opt-in", () => {
    const base = {
      handle: "DhakaWalker",
      avatar_id: "bowl" as const,
      goal_type: "everyday_fit" as const,
      weight_zone: "60-69 kg",
    };

    expect(buddyProfileCreateSchema.safeParse(base).success).toBe(false);
    expect(
      buddyProfileCreateSchema.safeParse({ ...base, age_confirmed: false })
        .success
    ).toBe(false);
    expect(
      buddyProfileCreateSchema.safeParse({ ...base, age_confirmed: true })
        .success
    ).toBe(true);
  });
});

describe("HealthyBuddy matching & safety service", () => {
  beforeEach(() => {
    resetOfflineBuddyStore();
  });

  it("scores shared goal (+3), weight_zone (+2), area_slug (+2), and streak tier (+1)", () => {
    const perfect = computeBuddyMatchScore(
      {
        goal_type: "fat_loss",
        weight_zone: "60-69 kg",
        area_slug: "mirpur",
        streak_count: 8,
      },
      {
        goal_type: "fat_loss",
        weight_zone: "60-69 kg",
        area_slug: "mirpur",
        streak_count: 14,
      }
    );
    expect(perfect.score).toBe(8);
    expect(perfect.reasons).toEqual([
      "Same goal",
      "Same weight zone",
      "Same area",
      "Similar streak",
    ]);

    const partial = computeBuddyMatchScore(
      {
        goal_type: "fat_loss",
        weight_zone: "60-69 kg",
        area_slug: "mirpur",
        streak_count: 2,
      },
      {
        goal_type: "muscle_gain",
        weight_zone: "60-69 kg",
        area_slug: "banani",
        streak_count: 12,
      }
    );
    expect(partial.score).toBe(2);
    expect(partial.reasons).toEqual(["Same weight zone"]);
  });

  it("enforces zero PII in discover DTOs", async () => {
    await createOrUpsertBuddyProfile(U(1), {
      handle: "Viewer_01",
      avatar_id: "bowl",
      goal_type: "fat_loss",
      weight_zone: "70-79 kg",
      area_slug: "mirpur",
      age_confirmed: true,
    });
    await createOrUpsertBuddyProfile(U(2), {
      handle: "Peer_02",
      avatar_id: "dumbbell",
      goal_type: "fat_loss",
      weight_zone: "70-79 kg",
      area_slug: "mirpur",
      age_confirmed: true,
    });

    const result = await discoverBuddies(U(1));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const peer = result.data.matches[0];
    expect(peer).toBeDefined();
    expect(peer).not.toHaveProperty("whatsapp_number");
    expect(peer).not.toHaveProperty("whatsapp_e164");
    expect(peer).not.toHaveProperty("display_name");
    expect(peer).not.toHaveProperty("full_name");
    expect(peer).not.toHaveProperty("weight_kg");
  });

  it("enforces the 3-message pre-accept stranger cap and unlocks after accept", async () => {
    await createOrUpsertBuddyProfile(U(1), {
      handle: "Sender_01",
      avatar_id: "bowl",
      goal_type: "fat_loss",
      weight_zone: "60-69 kg",
      age_confirmed: true,
    });
    await createOrUpsertBuddyProfile(U(2), {
      handle: "Receiver_02",
      avatar_id: "tea_cup",
      goal_type: "fat_loss",
      weight_zone: "60-69 kg",
      age_confirmed: true,
    });

    for (let i = 1; i <= BUDDY_MAX_PRE_ACCEPT_MESSAGES; i++) {
      const res = await sendBuddyMessage(U(1), {
        receiverId: U(2),
        message_type: "text",
        body: `Intro ${i}`,
      });
      expect(res.ok).toBe(true);
    }

    const blocked4th = await sendBuddyMessage(U(1), {
      receiverId: U(2),
      message_type: "text",
      body: "Intro 4 should fail",
    });
    expect(blocked4th.ok).toBe(false);
    if (!blocked4th.ok) {
      expect(blocked4th.error.code).toBe("PRE_ACCEPT_LIMIT");
    }

    await sendBuddyRequest(U(1), U(2));
    const accepted = await updateBuddyConnection(U(2), U(1), "accept");
    expect(accepted.ok).toBe(true);

    const afterAccept = await sendBuddyMessage(U(1), {
      receiverId: U(2),
      message_type: "cheer",
      body: "Nice streak!",
    });
    expect(afterAccept.ok).toBe(true);
  });

  it("enforces the multi-buddy cap of 10 accepted connections", async () => {
    await createOrUpsertBuddyProfile(U(1), {
      handle: "PopularUser",
      avatar_id: "running_shoe",
      goal_type: "everyday_fit",
      weight_zone: "60-69 kg",
      age_confirmed: true,
    });

    for (let i = 2; i <= BUDDY_MAX_ACCEPTED_CONNECTIONS + 2; i++) {
      await createOrUpsertBuddyProfile(U(i), {
        handle: `Friend_${i}`,
        avatar_id: "bowl",
        goal_type: "everyday_fit",
        weight_zone: "60-69 kg",
        age_confirmed: true,
      });
    }

    for (let i = 2; i <= BUDDY_MAX_ACCEPTED_CONNECTIONS + 1; i++) {
      const req = await sendBuddyRequest(U(1), U(i));
      expect(req.ok).toBe(true);
      const acc = await updateBuddyConnection(U(i), U(1), "accept");
      expect(acc.ok).toBe(true);
    }

    const eleventhReq = await sendBuddyRequest(
      U(1),
      U(BUDDY_MAX_ACCEPTED_CONNECTIONS + 2)
    );
    expect(eleventhReq.ok).toBe(false);
    if (!eleventhReq.ok) {
      expect(eleventhReq.error.code).toBe("MAX_BUDDIES_REACHED");
    }
  });

  it("isolates blocked and reported users from discovery, requests, and chat", async () => {
    await createOrUpsertBuddyProfile(U(1), {
      handle: "Alice_01",
      avatar_id: "bowl",
      goal_type: "fat_loss",
      weight_zone: "60-69 kg",
      age_confirmed: true,
    });
    await createOrUpsertBuddyProfile(U(2), {
      handle: "Bob_02",
      avatar_id: "boiled_egg",
      goal_type: "fat_loss",
      weight_zone: "60-69 kg",
      age_confirmed: true,
    });

    const reportRes = await reportAndBlockBuddy(U(1), {
      reportedUserId: U(2),
      reason: "Spam or promotion",
    });
    expect(reportRes.ok).toBe(true);

    const aliceDiscover = await discoverBuddies(U(1));
    expect(aliceDiscover.ok).toBe(true);
    if (aliceDiscover.ok) {
      expect(aliceDiscover.data.people).toHaveLength(0);
    }

    const bobDiscover = await discoverBuddies(U(2));
    expect(bobDiscover.ok).toBe(true);
    if (bobDiscover.ok) {
      expect(bobDiscover.data.people).toHaveLength(0);
    }

    const reqRes = await sendBuddyRequest(U(2), U(1));
    expect(reqRes.ok).toBe(false);

    const msgListRes = await listBuddyMessages(U(1), U(2));
    expect(msgListRes.ok).toBe(false);

    const msgSendRes = await sendBuddyMessage(U(2), {
      receiverId: U(1),
      message_type: "text",
      body: "Hi again",
    });
    expect(msgSendRes.ok).toBe(false);
  });

  it("auto-hides a reported user from discovery after 3 unique reporters", async () => {
    const targetId = U(99);
    await createOrUpsertBuddyProfile(targetId, {
      handle: "FlaggedUser",
      avatar_id: "bowl",
      goal_type: "fat_loss",
      weight_zone: "60-69 kg",
      age_confirmed: true,
    });
    for (const id of [U(10), U(11), U(12), U(13)]) {
      await createOrUpsertBuddyProfile(id, {
        handle: `Reporter_${id.slice(-2)}`,
        avatar_id: "tea_cup",
        goal_type: "fat_loss",
        weight_zone: "60-69 kg",
        age_confirmed: true,
      });
    }

    // 1st unique reporter + duplicate from same reporter should NOT auto-hide.
    const r1 = await reportAndBlockBuddy(U(10), {
      reportedUserId: targetId,
      reason: "Spam or promotion",
    });
    const r1Dup = await reportAndBlockBuddy(U(10), {
      reportedUserId: targetId,
      reason: "Spam or promotion",
    });
    expect(r1.ok && r1.data.autoHidden).toBe(false);
    expect(r1Dup.ok && r1Dup.data.autoHidden).toBe(false);

    // 2nd unique reporter still below threshold.
    const r2 = await reportAndBlockBuddy(U(11), {
      reportedUserId: targetId,
      reason: "Harassment or rude message",
    });
    expect(r2.ok && r2.data.autoHidden).toBe(false);

    // 3rd unique reporter triggers auto-hide.
    const r3 = await reportAndBlockBuddy(U(12), {
      reportedUserId: targetId,
      reason: "Asking for phone number or link",
    });
    expect(r3.ok && r3.data.autoHidden).toBe(true);

    const targetProfile = await getBuddyProfile(targetId);
    expect(targetProfile.ok && targetProfile.data?.is_discoverable).toBe(false);

    // An unrelated user should no longer see the auto-hidden user in discovery.
    const unrelatedDiscover = await discoverBuddies(U(13));
    expect(unrelatedDiscover.ok).toBe(true);
    if (unrelatedDiscover.ok) {
      expect(
        unrelatedDiscover.data.people.some((p) => p.user_id === targetId)
      ).toBe(false);
    }
  });
});
