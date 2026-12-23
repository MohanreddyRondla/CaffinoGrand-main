"use client";

import { ChatBubbleIcon } from "@/components/ui/icons";
import { useRestaurant } from "@/hooks/useSiteData";
import { whatsappUrl } from "@/lib/restaurant";

/**
 * WhatsApp floating action (04 Organisms 4.8): #2E7D4F, shadow lg. Desktop: pill "Chat on WhatsApp"
 * (52px, 32px from the right). Tablet/mobile: 56px circle (24 / 16px from the right).
 * Uses only the official number from the restaurant settings; renders nothing until it is set.
 */
export function WhatsAppButton({ phoneE164, message }: { phoneE164?: string | null; message?: string }) {
  const info = useRestaurant();
  const number = phoneE164 === undefined ? info?.whatsapp : phoneE164;
  const href = whatsappUrl(number, message);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with Caffino Grand on WhatsApp (opens WhatsApp)"
      data-whatsapp-fab
      className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-(--z-fab) inline-flex size-14 items-center justify-center rounded-full bg-success text-white shadow-lg transition-colors hover:bg-success-hover md:right-6 md:bottom-6 lg:right-8 lg:bottom-8 lg:h-[52px] lg:w-auto lg:min-w-48 lg:gap-2.5 lg:pr-5 lg:pl-4"
    >
      <ChatBubbleIcon size={28} className="lg:size-6" />
      <span className="hidden text-label font-semibold lg:inline">Chat on WhatsApp</span>
    </a>
  );
}
