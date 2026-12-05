import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Copy, Heading, Notice, Page } from '../ui/components';
import { configured } from '../config';
import { signInWithGoogle } from '../services/backend';
export function AuthScreen() {
  const [privacy, setPrivacy] = useState(false);
  return (
    <Page>
      <View style={{ paddingTop: 48, gap: 16 }}>
        <Copy size={38} bold>
          HostelBite
        </Copy>
        <Heading
          title="Good food. Closer to home."
          subtitle="Buy and sell sealed food with students in your KIIT hostel."
        />
      </View>
      {configured ? (
        <>
          <Button title="Continue with Google" onPress={signInWithGoogle} />
          <Copy muted>
            Choose your hostel after signing in. Your email is used for your account; it is not
            shown on food listings.
          </Copy>
        </>
      ) : (
        <Notice
          error
          text="The live service is not configured in this build. Ask the HostelBite team for the configured app."
        />
      )}
      <Button
        title="Privacy & community rules"
        kind="outline"
        onPress={() => setPrivacy(!privacy)}
      />
      {privacy && <PrivacyContent />}
    </Page>
  );
}
export function PrivacyContent() {
  return (
    <View style={{ gap: 14 }}>
      <Copy size={22} bold>
        Your data, in plain language
      </Copy>
      <Copy>
        Google provides your account identity and name. You choose your hostel and room. Students in
        your hostel can see your listings, name, room, and reviews. Hostel membership is
        self-declared, not verified by KIIT.
      </Copy>
      <Copy>
        Your phone number is hidden unless you choose to share it. Order conversations are visible
        to the buyer and seller. Admins can review reports and order details, and restrict selling.
      </Copy>
      <Copy>
        Account and marketplace data are stored with Supabase. If you enable notifications, your
        device token and notification content are sent through Expo’s push service. Push messages
        avoid including chat contents.
      </Copy>
      <Copy>
        You can delete your account from Profile. This cancels active orders, removes your contact
        details and photos, and anonymizes your profile and messages. Minimal transaction and
        moderation records remain without your name or room.
      </Copy>
      <Copy>
        To keep the app reliable, it reports coarse error codes, app version, and platform to
        Supabase. Reports contain no chat text, photos, raw error messages, or device tokens and are
        removed after seven days. Team admins receive service alerts when repeated errors or stuck
        orders need attention.
      </Copy>
      <Copy>
        Food suggestions use your saved food, followed sellers, and completed pickups. Each
        suggestion explains why it appears. Suggestions stay within your hostel and use the data
        already stored for your account; no external recommendation service receives it.
      </Copy>
      <Copy size={22} bold>
        Keep it safe and simple
      </Copy>
      <Copy>
        Sell only unopened commercially packaged food and non-alcoholic drinks. Do not list expired
        food, opened packets, alcohol, tobacco, homemade food, or misleading products. Check
        packaging and dates before paying. Payments and any refunds are arranged directly between
        buyer and seller.
      </Copy>
      <Copy>
        Use listing reports for damaged items, misleading information, or abusive conduct. The team
        can remove listings or reviews and suspend selling. Be respectful in chat; do not share
        another student’s private information.
      </Copy>
    </View>
  );
}
