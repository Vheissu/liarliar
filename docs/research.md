# What can a video tell us?

Pitch changes and movements can help you find a moment in an interview. They can't establish whether someone lied. Even a false statement could be a mistake. Liar Liar keeps the measurements separate from the evidence for each claim.

## Voice

[Sporer and Schwandt (2006)](https://doi.org/10.1002/acp.1190) found a small average association between pitch and deception across studies. Results varied with the situation, including how much time speakers had to prepare. A higher note on one word gives us no reliable way to classify it as true or false.

## Movement

[Wiseman and colleagues (2012)](https://doi.org/10.1371/journal.pone.0040259) tested the idea that looking in a particular direction reveals a lie. None of their three studies supported it. A camera also gives us a poor view of what someone is looking at, especially through glasses.

[Vrij, Hartwig and Granhag (2019)](https://doi.org/10.1146/annurev-psych-010418-103135) reviewed decades of work on nonverbal behaviour. The cues were too weak and inconsistent to judge individual speakers. A head turn or a shift in posture can reflect the interviewer moving, a change of camera angle or simply getting comfortable.

## Clusters

A [book review in the CIA’s Studies in Intelligence](https://www.cia.gov/resources/csi/static/Intel-Officers-Bookshelf-57.1.pdf#page=3) describes how former examiners considered the timing of several verbal and nonverbal cues together. The review gives no accuracy test for a video classifier. [Hartwig and Bond (2014)](https://doi.org/10.1002/acp.3052) estimated that combining cues could distinguish true and false messages above chance. Their studies included speech content. That result doesn’t establish an accuracy rate for a frame of video.

## Calculation

The app uses recent behaviour as a reference. It doesn’t assume the speaker was telling the truth during that period. The following settings are engineering choices for finding video sections to review.

- Take medians in roughly 200 ms intervals. Leave an interval blank when fewer than half its frames or fewer than two frames have usable readings.
- Compare the last two seconds with up to 20 seconds immediately before them in the same shot and speaker turn. Require at least two seconds of earlier samples and enough history for two signals.
- Set the range around the median using the largest of three scaled median absolute deviations, 1.5 times the interquartile range and a minimum margin. The margins are 20 Hz or 18% of baseline pitch, whichever is greater, four percentage points for iris position, seven degrees for head rotation and eight percentage points per second for shoulder speed.
- Count a shift after two consecutive samples beyond the same side of the range. Count each signal once, even if it crosses repeatedly. Consecutive windows with at least two shifts form one cluster. The marker jumps to the first peak.

Two signals may reflect one gesture. A turn of the head can move the apparent position of the iris. Inspect the clip before interpreting any change.

## Design

The graphs keep their physical units and leave gaps when tracking fails. Adjacent frames capture the same gesture many times. Counting them as independent evidence would exaggerate its significance. Only the words and their context go into the source checks. Review the clip and each linked source before relying on a result.
