import { useParams } from 'react-router-dom';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';

const pages = {
  privacy: {
    title: 'Privacy policy',
    sections: [
      ['Information we use', 'SpotEarn uses your phone number, profile details, vehicle information, booking data, and payment references to provide parking services. We do not display your phone or exact address publicly before a booking is confirmed.'],
      ['Payments and records', 'Razorpay processes test-mode payments for the challenge demo. Wallet and escrow records are maintained for booking, refund, and reconciliation purposes. Never share an OTP or payment credential with a host or guard.'],
      ['Location and photos', 'Location is requested only when you choose nearby search or pin a spot. Listing photos are restricted to JPG, PNG, or WebP under 2 MB.'],
      ['Job applications', 'If you apply for a role, your name, email, resume link, portfolio link, and application answers are stored for hiring review. Access is restricted to authorized project operators. Applications are retained only as long as needed for the hiring process and applicable record-keeping.'],
      ['Your choices', 'You can export your account data or request account deletion from Profile. Some financial records may be retained when required for reconciliation or legal obligations.'],
      ['Demo status', 'The challenge demo uses Supabase test phone numbers and Razorpay test mode. It is not a live payment service.'],
    ],
  },
  terms: {
    title: 'Terms of service',
    sections: [
      ['Bookings', 'A booking is valid only for the selected time, vehicle type, and spot rules. Entry instructions are shown after confirmation. A listing may be removed if the host or administrator finds it unsafe or inaccurate.'],
      ['Payments', 'The demo uses Razorpay TEST credentials and an internal escrow ledger. No real money is charged in the challenge demo. Production payment availability depends on approved provider credentials and terms.'],
      ['Cancellations', 'The demo refund policy is shown before payment: 100% more than two hours before start, 80% within two hours, and 100% for host cancellation. No-show refunds are 50%.'],
      ['Host responsibilities', 'Hosts must have permission to list a space, accurately describe access and restrictions, and keep availability current.'],
      ['Safety', 'Drivers must follow society and building rules, provide accurate vehicle details, and use the QR/OTP pass for gate verification.'],
      ['Pilot limitations', 'Impact values are estimates for the Bengaluru pilot and are not independently verified citywide statistics.'],
    ],
  },
} as const;

export default function LegalPage() {
  const { type = 'privacy' } = useParams();
  const page = pages[type === 'terms' ? 'terms' : 'privacy'];
  return <AppShell><article className="mx-auto max-w-3xl"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">SpotEarn</p><h1 className="mt-2 text-3xl font-extrabold tracking-[-.05em]">{page.title}</h1><p className="mt-2 text-xs text-muted-foreground">Challenge demo · Last updated December 2026</p><div className="mt-6 space-y-4">{page.sections.map(([title,body])=><Card key={title} className="p-5"><h2 className="font-bold">{title}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p></Card>)}</div></article></AppShell>;
}
