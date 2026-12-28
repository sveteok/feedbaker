import FeedbackCard from "@/components/feedback/FeedbackCard";
import { SvgDashboard, SvgPromo, SvgSecure, SvgWidget } from "@/components/Svg";
import { Section, SectionContent, TableHolder, Title } from "@/components/Ui";

const exampleFeedback = [
  {
    feedback_id: "example-calendar",
    site_id: "",
    author: "Nora Reed",
    body: "Could the booking calendar show available times in my time zone?",
    public: true,
    comment: "Thanks for the suggestion. We're adding a time zone selector to the calendar.",
    created_on: new Date("2026-01-08T12:00:00Z"),
    updated_on: new Date("2026-01-09T12:00:00Z"),
  },
  {
    feedback_id: "example-keyboard",
    site_id: "",
    author: "Leo Finch",
    body: "The reading list is easy to use. It would be helpful to reorder books with the keyboard.",
    public: true,
    comment: "You can now move a book up or down using the buttons beside its title.",
    created_on: new Date("2026-01-06T12:00:00Z"),
    updated_on: new Date("2026-01-10T12:00:00Z"),
  },
];

export default function MainPage() {
  return (
    <>
      <Section className="p-4 gap-4 grid grid-cols-3" promo>
        <div className="p-4 items-start col-span-2">
          <h1 className="text-2xl font-bold text-left">
            Gather User Feedback
            <br />
            That Matters
          </h1>
          <p>
            Simple, powerful feedback management for your website and apps.
            <br />
            {`Join now. It's Free!`}
          </p>
        </div>
        <div className="grid flex-1 text-sky-600 bg-black/10 p-4  items-center justify-center">
          <SvgPromo />
        </div>
      </Section>
      <Section>
        <Title>Key features</Title>
        <div className="grid grid-cols-3 gap-4 text-amber-800">
          <div className="flex flex-1 flex-col gap-2 text-center justify-center items-center p-4 bg-gray-100 border-4 border-amber-800/20">
            <SvgWidget />
            Lightweight Embeddable Widget
          </div>

          <div className="flex  flex-1 flex-col gap-2 text-center justify-center items-center p-4 bg-gray-100 border-4 border-amber-800/20">
            <SvgDashboard />
            <div className="flex-1">Owner Dashboard & Moderation</div>
          </div>
          <div className="flex  flex-1 flex-col gap-2 text-center justify-center items-center p-4 bg-gray-100 border-4 border-amber-800/20">
            <SvgSecure />
            <div className="flex-1">Secure Google Oauth</div>
          </div>
        </div>
      </Section>
      <Section>
        <Title>Example Feedback</Title>
        <SectionContent>
          <TableHolder>
            {exampleFeedback.map((feedback) => (
              <FeedbackCard key={feedback.feedback_id} feedback={feedback} user={null} />
            ))}
          </TableHolder>
        </SectionContent>
      </Section>
    </>
  );
}
