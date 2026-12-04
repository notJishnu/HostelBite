import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, Copy, Field, Notice, common } from './components';
import { usePalette } from './theme';
import { uid, useMe, useStore } from '../state/Store';
import type { Review } from '../domain/marketplace';

export function ReportForm({
  listingId,
  reviewOrderId,
  onDone,
}: {
  listingId?: string;
  reviewOrderId?: string;
  onDone: () => void;
}) {
  const { run } = useStore();
  const [category, setCategory] = useState('Other');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  return (
    <View style={{ gap: 12 }}>
      <Copy bold>Help the team understand the issue</Copy>
      <View style={common.wrap}>
        {['Food or packaging', 'Misleading listing', 'Abusive content', 'Other'].map((x) => (
          <Chip key={x} title={x} selected={category === x} onPress={() => setCategory(x)} />
        ))}
      </View>
      <Field
        label="Report details"
        value={reason}
        onChangeText={setReason}
        maxLength={500}
        multiline
        placeholder="Describe what happened. Avoid private contact details."
      />
      {error ? <Notice error text={error} /> : null}
      <Button
        title="Submit report"
        disabled={reason.trim().length < 3}
        onPress={async () => {
          const result = await run({
            type: 'report',
            id: uid(),
            listingId,
            reviewOrderId,
            category,
            reason,
          });
          if (!result.ok) setError(result.error);
          else onDone();
        }}
      />
    </View>
  );
}

export function ReviewCard({ review: r }: { review: Review }) {
  const { state, run } = useStore();
  const me = useMe();
  const c = usePalette();
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [stars, setStars] = useState(r.stars);
  const [text, setText] = useState(r.text);
  const [reply, setReply] = useState(r.reply ?? '');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  return (
    <View style={{ gap: 10, paddingVertical: 16, borderBottomColor: c.line, borderBottomWidth: 1 }}>
      <View style={common.between}>
        <Copy bold style={{ flex: 1 }}>
          {state.people.find((p) => p.id === r.buyerId)?.name ?? 'Student'}
        </Copy>
        <Copy bold>{r.stars}/5</Copy>
      </View>
      <Copy size={12} muted>
        Completed purchase{r.updatedAt ? ' · Edited' : ''}
        {r.createdAt ? ` · ${new Date(r.createdAt).toLocaleDateString('en-IN')}` : ''}
      </Copy>
      {r.text ? <Copy>{r.text}</Copy> : <Copy muted>Rating only</Copy>}
      {r.reply ? (
        <View style={{ padding: 14, gap: 4, backgroundColor: c.input, borderRadius: 12 }}>
          <Copy size={13} bold>
            Seller’s reply
          </Copy>
          <Copy>{r.reply}</Copy>
        </View>
      ) : null}
      <View style={common.wrap}>
        {me.id === r.buyerId && (
          <Button
            title={editing ? 'Cancel editing' : 'Edit review'}
            kind="outline"
            onPress={() => {
              setEditing(!editing);
              setStars(r.stars);
              setText(r.text);
            }}
          />
        )}
        {me.id === r.sellerId && !me.suspended && (
          <Button
            title={replying ? 'Cancel reply' : r.reply ? 'Edit reply' : 'Reply to review'}
            kind="outline"
            onPress={() => {
              setReplying(!replying);
              setReply(r.reply ?? '');
            }}
          />
        )}
        <Button
          title={reporting ? 'Cancel report' : 'Report review'}
          kind="outline"
          onPress={() => setReporting(!reporting)}
        />
      </View>
      {editing && (
        <>
          <View style={common.wrap}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Chip
                key={n}
                title={`${n} stars`}
                selected={stars === n}
                onPress={() => setStars(n)}
              />
            ))}
          </View>
          <Field
            label="Edit written review"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={500}
          />
          <Button
            title="Save review changes"
            onPress={async () => {
              const result = await run({ type: 'editReview', orderId: r.orderId, stars, text });
              if (!result.ok) setError(result.error);
              else {
                setEditing(false);
                setError('');
                setFeedback('Review updated.');
              }
            }}
          />
        </>
      )}
      {replying && (
        <>
          <Field
            label="Your public reply"
            value={reply}
            onChangeText={setReply}
            multiline
            maxLength={500}
          />
          <Button
            title="Publish reply"
            disabled={!reply.trim()}
            onPress={async () => {
              const result = await run({ type: 'reviewReply', orderId: r.orderId, text: reply });
              if (!result.ok) setError(result.error);
              else {
                setReplying(false);
                setError('');
                setFeedback('Reply published.');
              }
            }}
          />
        </>
      )}
      {reporting && (
        <ReportForm
          reviewOrderId={r.orderId}
          onDone={() => {
            setReporting(false);
            setFeedback('Report submitted. Track its status in My reports.');
          }}
        />
      )}
      {error ? <Notice error text={error} /> : null}
      {feedback ? (
        <Copy accessibilityLiveRegion="polite" size={13}>
          {feedback}
        </Copy>
      ) : null}
    </View>
  );
}
