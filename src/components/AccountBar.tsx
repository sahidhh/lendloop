"use client";

import { Suspense, type ReactNode } from "react";
import { UserButton, useUser } from "@clerk/nextjs";
import { PixelAvatar } from "./PixelAvatar";
import { TrustedMark } from "./ui";

const SIZE = 32;

// Clerk 7's UserButton takes no custom trigger. So the trigger stays Clerk's
// (it owns the menu, keyboard and focus), its default avatar image is made
// transparent, and our PixelAvatar sits under it as the visible face.
// Users with an uploaded photo keep the photo.
function AccountMenu() {
  const { isLoaded, user } = useUser();
  const pixel = isLoaded && !!user && !user.hasImage;

  return (
    <div className="relative size-8 shrink-0">
      {pixel && <PixelAvatar seed={user.id} size={SIZE} className="absolute inset-0" />}
      <div className="relative">
        <Suspense>
          <UserButton
            appearance={{
              elements: {
                userButtonTrigger: {
                  borderRadius: 8,
                  "&:focus-visible": {
                    outline: "2px solid var(--focus)",
                    outlineOffset: 2,
                    boxShadow: "none",
                  },
                },
                userButtonAvatarBox: {
                  width: SIZE,
                  height: SIZE,
                  borderRadius: 8,
                  ...(pixel ? { background: "transparent", boxShadow: "none" } : {}),
                },
                userButtonAvatarImage: pixel ? { opacity: 0 } : {},
                // Clerk's menu cannot render our identicon; without a photo, show no avatar there.
                userPreviewAvatarBox: pixel ? { display: "none" } : {},
              },
            }}
          />
        </Suspense>
      </div>
    </div>
  );
}

// The signed-in header cluster, shared by the landing page and /app.
export function AccountBar({
  name,
  isAdmin,
  trusted,
  action,
}: {
  name?: string;
  isAdmin?: boolean;
  trusted?: boolean;
  action?: ReactNode;
}) {
  const { user } = useUser();
  const shown =
    name ?? user?.fullName ?? user?.username ?? user?.primaryEmailAddress?.emailAddress ?? "";
  return (
    <div className="flex min-w-0 items-center gap-3">
      {action}
      {shown && <span className="hidden truncate text-sm text-text-2 sm:inline">{shown}</span>}
      {isAdmin && <span className="rounded-md bg-raised px-2 py-0.5 text-xs text-text-2">Admin</span>}
      {trusted && <TrustedMark />}
      <AccountMenu />
    </div>
  );
}
