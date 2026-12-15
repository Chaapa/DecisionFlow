# Dashboard guide

[Open the local app](http://127.0.0.1:8501) after following the [setup instructions](../README.md#run-locally). The dashboard uses its own synthetic queue. The [FiFAR benchmark](fifar/report.md) runs separately.

## A quick tour

1. **Compare** starts on the four test months with 4,000 synthetic applications and five simulated reviewers. At a 10% limit each strategy can send 100 cases per month to analysts. The two bars show total error costs and review fees. The vertical ticks mark the predictions.
2. Open the [period picker](period.jpg). Choose month 6 and month 7, then **Apply period**. Each strategy sees the same 2,000 cases. Joint assignment costs 10,360 units and Top risk costs 14,860. **Net savings** breaks the difference of 4,500 into missed fraud, false flags and review fees. **How they differ** explains the two rules using a case from the selection.
3. In **Monthly**, choose **Test only**. Select **Weeks**, **F1 score** and **Gaps**. Choose the second week in month 6. With the default settings Joint assignment predicted 39.8% and achieved 37.2%, a gap of −2.6 percentage points. Select a number in **Predictions** to inspect that strategy. **Entire period** combines the groups again.
4. **Review capacity** varies the monthly limit from 0% to 40% on the same applications. At 10%, **Try 15%** raises the monthly allowance by 50 reviews. Across the four test months, Joint assignment costs 900 fewer units and Top risk costs 320 more. Select any point on the chart to apply its limit. Use **Reset** to return to the 10% test scenario.
5. In **Team**, compare **Specialists**, **Equal skills** and **Changed specialties**. **Data & use** compares the skill profiles on the selected cases. To inspect an error, choose month 5 alone on **Compare**, switch on **One analyst offline**, select the **Missed fraud** count in the Joint assignment row and open **DF-04903**.

## From the review limit to the test result

Click [**400 reviews max**](review-limit.jpg) next to the slider. One review means an analyst checks one application. A 10% limit on 1,000 applications allows 100 checks each month, or 400 across months 5 to 8. Unused capacity expires each month. Switching the first analyst offline leaves 300 checks available. A strategy may use fewer. **Auto only** uses zero. Only completed reviews incur a fee.

**Prediction vs test** on **Compare** opens the chart below the outcomes. Each strategy keeps its color. Click a strategy’s name to toggle its actual line. Click the entry ending in **· Predicted** to toggle its dashed forecast independently. The forecast estimates the cost or errors before the simulation reveals its answers. The solid line scores the same assignments against those answers. Choose **Cost**, **Missed fraud** or **False flags**. Select a point to keep its values, then **Explain the gap** to inspect the two strategies. Arrow keys move the selection and Escape clears it. Choosing a single month shows four simulated weeks. **By review limit** previews different limits without changing the shift.

![Predicted and realized costs for the two strategies](predictions.jpg)

Select [**Plot difference**](difference.jpg) to compare the expected advantage with the actual one. The chart subtracts the selected strategy from the comparison rule. For costs this gives net savings. For missed fraud and false flags it gives the number of errors avoided. **Both strategies** restores your previous selection of individual lines. The difference and its prediction also have independent controls.

At the default 10% limit over months 5 to 8, both strategies cost more than predicted. Top risk exceeded its forecast by more, so Joint assignment saved **3,352 units more than expected**. Each gap equals the actual result minus its prediction.

| Test months 5 to 8 | Prediction | Actual | Gap |
| --- | ---: | ---: | ---: |
| Joint assignment cost | 19,004 | 20,590 | +1,586 |
| Top risk cost | 23,312 | 28,250 | +4,938 |
| Savings against Top risk | 4,308 | 7,660 | +3,352 |

Open [**Model**](models.jpg) to run the same strategies with another fraud predictor. The default comes from month 4 validation. The four test months give these results for **Specialists**, **Joint assignment**, a 10% review limit and the original prices.

| Risk model | Brier ↓ | Average precision ↑ | Predicted cost | Test cost | Misses | False flags |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Logistic regression | 0.0995 | 0.476 | 19,004 | 20,590 | 111 | 909 |
| Gradient boosting | 0.1025 | 0.437 | 19,006 | 22,270 | 137 | 817 |
| Histogram boosting | 0.1030 | 0.438 | 19,502 | 22,340 | 131 | 884 |
| Calibrated score | 0.1111 | 0.369 | 21,921 | 26,520 | 195 | 662 |

Classic gradient boosting avoids 92 false flags compared with logistic regression, saving 920 units. It misses 26 more frauds, costing 2,600 units. Both use 400 reviews. That explains the 1,680 extra units on this particular test. All costs use illustrative units. These synthetic results cannot establish which model a production service should use.

**Export models** saves the validation results, selected-period metrics, expected and realized costs, error counts and scenario settings. See [training and selection](methods.md#risk-model-comparison) for the distinction between the original benchmark and the extra model.

## Comparing months and strategies

- **Compare** explains the difference between two strategies for the chosen period and limit. Select a count in **Outcomes** to inspect that rule’s alerts. Open a value in **Business** or **ML metrics** for the calculation.
- **Monthly** plots all seven strategies at one limit. Click names to hide lines. When results coincide, a link identifies the rules sharing the same line. The [table of seven strategies](strategies.jpg) includes a description of every rule and updates for the selected point. **Model quality** checks the shared risk forecasts against true simulated labels before routing. **ML metrics** evaluates the final decisions made by each rule.
- **Review capacity** shows how changing the number of manual checks affects costs and errors. The [limits table](capacity.jpg) compares two staffing levels for each rule. Its savings column compares limits within each strategy. The heatmap uses the comparison strategy chosen on **Compare**.

![Monthly results for all seven strategies](monthly.jpg)

**Values** gives each strategy two independent entries. **Joint assignment** toggles its actual result and **Joint assignment · Predicted** toggles its dashed forecast. Click **Actual** or **Predicted** above the chart to show or hide a whole group. The counters show how many lines are visible in each group.

To [compare two forecasts alone](predicted-lines.jpg) from the default view, turn off **Actual** and turn on **Top risk · Predicted**. The legend keeps both values and their gap visible even when a line is hidden. It follows the pointer and otherwise shows the pinned or latest point.

[**Gaps**](weekly-gaps.jpg) plots actual minus predicted around zero. A positive cost gap means overspending, while a positive savings gap means extra savings. Rate gaps use percentage points. Review volume and fees are fixed when cases are assigned.

Select a month or week, then open [**Predictions**](monthly-predictions.jpg) below the chart. The table compares all seven rules for the displayed metric. Click a number for the [breakdown of missed fraud, false flags and review fees](monthly-detail.jpg). With no point selected, this table covers the entire calendar range.

Months 1 to 3 supplied training data. Month 4 contributed 500 cases for calibration and 500 for model selection. Month 5 is the original holdout. Months 6 to 8 are fresh synthetic samples with 1,000 applications each. The [monthly analysis](methods.md#monthly-analysis) scores each cohort with the same final model. Each simulated week represents 250 consecutive cases. The original source has no dates within a month.

**Monthly CSV** and **Weekly CSV** save all seven strategies for each interval in the selected range. **Export comparison** saves one row per strategy for the full selection. These files include forecasts, actual results and signed gaps. They store rates and rate gaps as fractions. Multiply a rate gap by 100 to get percentage points.

### What the return means

At the default 10% cap with **Specialists**, the four test batches cost 20,590 units under Joint assignment, 23,320 under Auto only and 28,250 under Top risk. Savings against Top risk are 7,660 units. Savings against Auto only are 2,730 units after paying 400 in review fees, so review ROI is 2,730 ÷ 400 = 682.5%. These are simulated operating costs. Actual effects depend on the queue, reviewer skills and prices.

| Test month | Joint cost per case | Net vs Auto only | Review ROI | Misses | False flags |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5 | 5.15 | 470 | 470% | 29 | 215 |
| 6 | 5.12 | 750 | 750% | 27 | 232 |
| 7 | 5.24 | 900 | 900% | 29 | 224 |
| 8 | 5.08 | 610 | 610% | 26 | 238 |
