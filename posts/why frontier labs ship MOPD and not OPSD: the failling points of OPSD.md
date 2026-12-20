---
title: "Why Frontier Labs Ship MOPD and Not OPSD: The Failing Points of Self-distillation"
date: 2026-12-20
slug: why-frontier-labs-ship-mopd-not-opsd
description: Why frontier labs consolidate RL specialists with multi-teacher on-policy distillation (MOPD), and why on-policy self-distillation (OPSD) keeps failing, with my own experiments.
---

## Introduction

Recently, several frontier labs have picked up Multi-Teacher On-Policy Distillation (MOPD) for post-training reasoning models. MiMo, DeepSeek, Kimi, and MiniMax all train multiple domain specialists using RL and then distill them into one student (MOPD).

At the same time, On-Policy Self-Distillation (OPSD), where the model becomes its own teacher, has also gotten a lot of attention in research. Papers report token-efficiency and accuracy gains over GRPO. So why is no one shipping it?

This post explores the recent success of MOPD and the failing points of OPSD (along with my experiments with it).

Contents (skip to the relevant parts if you don't want to read them all):
1. Background (skip this if you are already familiar with OPSD and MOPD)
2. Why OPSD Fails: an in-depth look at the pitfalls of OPSD according to recent research
3. Why MOPD Succeeds
4. Conclusion and Open Questions


## Background
Before going into the failing points of OPSD and the success of MOPD, let's first understand what these training methods are. You can skip this section if you are already familiar with them.

### On-Policy Distillation

We can divide approaches to post-training a model into two kinds:
- Off-policy: the model learns to imitate data from an outside source
- On-policy: the model trains on its own rollouts

Off-policy training is usually done with SFT: the model tries to imitate external data. This is often used for distillation and has proven to be quite effective. However, the student learns only in the contexts the teacher visits. If the student makes a mistake, its reasoning can diverge, and the student doesn't learn how to correct itself.

On-policy training usually uses RL: the model generates a rollout and is then assigned a score to learn from. Since the model trains on its own samples, it learns to reason and recover from its own mistakes. Its drawback is that the reward is sparse: the model doesn't receive feedback on the specific steps it took to get an answer, which makes training inefficient.

On-policy distillation ([Agarwal et al., 2024](https://arxiv.org/abs/2306.13649)) combines the strengths of both: like RL, it trains on the student's own samples, and like distillation, it gives a dense, per-token training signal. [Lu and Thinking Machines Lab (2025)](https://thinkingmachines.ai/blog/on-policy-distillation/) give an accessible overview of this framing.

It works by training a student model to match a stronger teacher model's output distribution on trajectories sampled from the student itself. First, trajectories are sampled from the student model. Then, for every token position, the teacher provides a probability distribution over possible next tokens, which serves as a learning target for the student.

The standard OPD objective can be expressed as minimizing the per-token reverse KL between the student's and teacher's next-token distributions:

$$
\mathcal{L}_{\mathrm{OPD}} = \mathbb{E}_{x \sim \mathcal{D},\, y \sim \pi_\theta(\cdot|x)} \left[\sum_{t=1}^{|y|} D_{\mathrm{KL}}\big(\pi_\theta(\cdot|x,y_{<t}) \,\|\, \pi_{\mathrm{teacher}}(\cdot|x,y_{<t})\big)\right]
$$

Here:
- $x$ is the input prompt sampled from the training dataset $\mathcal{D}$.
- $y$ is a response sampled from the student policy $\pi_\theta$.
- $y_{<t}$ represents the tokens generated before position $t$.
- $\pi_\theta$ and $\pi_{\mathrm{teacher}}$ represent the student and teacher next-token probability distributions, respectively.
- $D_{\mathrm{KL}}$ measures the divergence between the two distributions.

The KL divergence is defined as:

$$
D_{\mathrm{KL}}(\pi_\theta \,\|\, \pi_{\mathrm{teacher}}) = \mathbb{E}_{v \sim \pi_\theta} \left[\log \pi_\theta(v) - \log \pi_{\mathrm{teacher}}(v)\right]
$$

where $v$ ranges over the vocabulary of possible next tokens.

Importantly, the student-generated trajectories determine the prefixes on which the student and teacher next-token distributions are computed. Therefore, minimizing this objective makes the student learn to match teacher behavior on its own trajectories.



### MOPD

While conventional OPD distills from a single teacher, Multi-Teacher On-Policy Distillation (MOPD) distills multiple domain-specialized teachers into a single student model. MOPD was introduced in Xiaomi's MiMo-V2-Flash technical report ([Xiaomi LLM-Core Team, 2026](https://arxiv.org/abs/2601.02780)) and studied in detail by [Ma et al. (2026)](https://arxiv.org/abs/2606.30406).

Reinforcement learning has been used to improve the capabilities of domain-specific models. However, what we want is a single model that performs well across all domains. This remains an open problem because different domains often need different RL approaches. For example, mathematical reasoning is trained with verifier-based RL, while software engineering is trained with agent-style RL in executable sandboxes. When we train a single model across many domains, competing training objectives can interfere with each other.

MOPD addresses this by conducting specialized RL independently and then distilling the capabilities into a single model. [Ma et al. (2026)](https://arxiv.org/abs/2606.30406) describe the process in three stages:
1. **General SFT:** A base model is fine-tuned on a broad dataset covering the target capabilities, yielding a shared SFT checkpoint.
2. **Domain-specialized RL:** Multiple copies of the SFT checkpoint are independently trained using domain-specific RL objectives. Each resulting model becomes an expert teacher for its respective domain.
3. **Multi-teacher distillation:** The original SFT checkpoint is used to initialize a student model. Then the student is trained on a multi-domain dataset with OPD, where the corresponding domain expert acts as the teacher.

The optimization objective follows the reverse KL formulation of OPD, with the single teacher replaced by the domain-specific teacher assigned to each prompt.

MOPD has since been widely adopted by several Chinese frontier labs, such as Xiaomi ([MiMo-V2-Flash](https://arxiv.org/abs/2601.02780)), DeepSeek ([DeepSeek-V4](https://arxiv.org/abs/2606.19348)), Moonshot AI ([Kimi K3](https://arxiv.org/abs/2607.24653)), and MiniMax ([M4](https://minimax.io/blog/m4-rl-mopd)).


### OPSD

OPD typically requires a separate teacher model. On-Policy Self-Distillation (OPSD), introduced by [Zhao et al. (2026)](https://arxiv.org/abs/2601.18734), builds on OPD by removing the need for a separate teacher model. Instead, a single model acts as both teacher and student, but with different contexts.

In OPSD, the teacher conditions on additional privileged information (PI), such as a ground-truth answer or a reference reasoning trace, while the student sees only the original problem. This additional context lets the teacher provide a more informed target distribution without needing a separate model.

#### Objective

Similar to OPD, OPSD maintains on-policy training by sampling trajectories from the student. However, instead of using a separately trained teacher, the teacher evaluates these trajectories with access to additional privileged information.

The objective can be expressed as minimizing the divergence between the student's and teacher's next-token distributions:

$$
\mathcal{L}_{\mathrm{OPSD}} = \mathbb{E}_{x,\, y^*,\, \hat y \sim \pi_S} \left[\frac{1}{|\hat y|}\sum_t D\big(\pi_S(\cdot|x,\hat y_{<t}) \,\|\, \pi_T(\cdot|x,y^*,\hat y_{<t})\big)\right]
$$

Here, $x$ is the input problem, $y^*$ is the PI, and $\hat y$ is a trajectory sampled from the student. $D$ represents a divergence between the two next-token distributions.

Notably, the original paper, [*Self-Distilled Reasoner*](https://arxiv.org/abs/2601.18734), used a thinking-mode asymmetry, where the student generated rollouts with its thinking off and the teacher supervised with its thinking on (more about this in a later section).

The authors demonstrate that this approach can achieve competitive mathematical reasoning performance while improving token efficiency compared to conventional reinforcement learning methods.



## Why OPSD Fails

The [*Self-Distilled Reasoner*](https://arxiv.org/abs/2601.18734) paper introduced OPSD with significant token-efficiency gains over GRPO ([Shao et al., 2024](https://arxiv.org/abs/2402.03300)), while also outperforming off-policy distillation.

However, when I recently looked into OPSD, I found something I thought was odd: its thinking-mode asymmetry. I ran my own experiments to see whether it would work on a model without a thinking mode, and OPSD degraded while OPD improved. This sent me down a rabbit hole, searching for papers on the pitfalls of OPSD in more detail.

In the following sections, I share the initial experiment that got me into this. Then, I go one by one through the specific failing points of OPSD according to recent papers.

### My initial experiments

A while ago, I read the original OPSD paper and read about its use of thinking-mode asymmetry. That part confused me because I thought it was a confounding variable that made it unclear whether privileged information actually helped with training. I also wanted to see whether OPSD would improve a reasoning model, so I ran my own experiments on a different reasoning model that has no separate thinking mode.[^retro]

**Results** (accuracy %, step 300):[^method]

| Model | MATH-500 | AMC23 | AIME25 | Mean | Gain |
|---|---|---|---|---|---|
| Base | 83.1 | 70.6 | 24.6 | 59.4 | — |
| OPD | 88.0 | 85.0 | 32.1 | 68.4 | **+8.9** |
| OPSD | 81.1 | 68.8 | 19.6 | 56.5 | **−2.9** |

**MATH-500 accuracy during training** (1 sample per problem; base ≈ 83):

| Step | 100 | 200 | 300 |
|---|---|---|---|
| OPD | 85.0 | 87.8 | 88.0[^fill] |
| OPSD | 83.2 | 81.4 | 79.6 |

We can see that without thinking-mode asymmetry, and on a reasoning model, OPSD consistently degrades while OPD gains. Notably, OPSD performance decreases over training steps while OPD performance increases.

The following sections explain plausible reasons why OPSD degraded.


### Instance-specific privileged information (PI) doesn't transfer

Under reverse KL, the best PI-free OPSD student isn't any one PI-conditioned teacher but a kind of average of all of them. [Zhu et al.](https://arxiv.org/abs/2605.11182) show that the optimal PI-free student at test time is the normalized geometric mean of the PI-conditioned teachers.

They argue that whether this average helps or hurts depends on the PI. In their tested settings, OPSD fails in domains like math because the PI is instance-specific. This means that when PI is problem-specific, as with math solutions, different problems use different privileged information. These different pieces of PI can lead to incompatible teacher behaviors that interfere with each other when averaged, so the student learns only the behavior these teacher policies have in common. As a result, the student is significantly weaker than a teacher conditioned on instance-specific PI.

On the other hand, they found that OPSD remains effective when PI follows a shared rule, because the average simply is the rule. This kind of PI can be found in prompt internalization or alignment. OPSD can internalize a prompt so that it is no longer needed at test time, but it can't internalize the solution to a specific problem.


### Leakage and rote memorization

Two papers found that OPSD can cause the student to become overly dependent on privileged information (PI), even though it isn't there at test time.

**Leakage.** [Yang et al.](https://arxiv.org/abs/2604.03128) found that OPSD-trained models sometimes cite a reference solution they can't see, and that this behavior became more frequent as training progressed.

Why would the student cite a solution that doesn't exist? OPSD makes the student act more like the teacher by minimizing the divergence between the teacher's and student's next-token distributions. The teacher has access to the reference solution as PI, so it can assign higher probability to tokens that refer to it. As a result, the student learns to refer to the reference solution even at test time, when it isn't there.

**Rote memorization.** The student can also become dependent on the reference solution without explicitly mentioning it. [Shen et al.](https://arxiv.org/abs/2607.02234) argue that because the teacher already knows the answer, it doesn't explore or self-correct. Since OPSD encourages the student to match the teacher's predictions at every step, this leads the student to memorize the specific reasoning path of the reference solution, damaging its ability to reason independently on problems it has never seen.

Leakage and memorization both come from how OPSD teaches the student to match a teacher that already knows the answer.


### It suppresses "wait" and self-correction

[Kaur et al.](https://arxiv.org/abs/2607.05184) found that OPSD suppresses **forking positions**, which are high-entropy positions in a reasoning trajectory where multiple plausible continuations can lead to different reasoning paths. These positions are often associated with tokens like "wait" and "hmm", and they drive exploration and self-correction.

[Kaur et al.](https://arxiv.org/abs/2607.05184) find that plain OPD from a stronger teacher still helps thinking models, but adding privileged information to the teacher's context discourages these tokens. Since the teacher already has access to the solution as PI, it faces less uncertainty about which reasoning path to follow. This causes it to assign lower probabilities to tokens associated with exploration and reflection.

This helps explain why OPSD's performance degradation is concentrated in thinking models with long reasoning budgets. Thinking models get their test-time scaling ability from exploring alternative reasoning paths and correcting mistakes, so by suppressing these tokens, OPSD degrades a model's ability to think longer.


### It doesn't generalize

[Adhinarta et al.](https://arxiv.org/abs/2610.18613) investigate whether minimizing the divergence between teacher and student actually improves performance on unseen problems. They measure the cosine similarity between the OPSD update and the policy gradient that maximizes expected reward on held-out problems.

A positive cosine similarity means that the two updates are aligned, while a negative one means that they conflict. Across all 24 OPSD variants evaluated on Qwen3 models ([Qwen Team, 2025](https://arxiv.org/abs/2505.09388)), the authors found negative cosine similarities ranging from −0.205 to −0.067. This suggests that optimizing the distillation objective can conflict with improving performance on unseen problems.

### It degrades over time

Unlike what we would expect from a successful training objective, increasing the number of training steps or the length of student rollouts can actually hurt performance. [Li et al.](https://arxiv.org/abs/2609.39118) observed that accuracy generally declined as training progressed, even as response lengths increased. In more severe cases, models experienced behavioral collapse, exhibiting repetition, hallucinations, and failures to generate an end-of-sequence token.


### The gains may not come from PI at all

Up until now, we have assumed that the performance gains of OPSD come from the privileged information available to the teacher (which is the entire point of OPSD). [Adhinarta et al.](https://arxiv.org/abs/2610.18613) challenge this assumption and address my concerns about the thinking-mode asymmetry.

The authors compare three teacher configurations while keeping the rest of the teacher prompt fixed. The teacher receives either the correct reference solution, a randomly shuffled solution from another problem, or no reference solution at all. Surprisingly, the correct reference solution achieved the highest average accuracy in only 3 out of 18 configurations, each by less than one percentage point.

So where are the gains actually coming from?

**Thinking-mode transfer.** In the original OPSD setup, the teacher operates with thinking enabled while the student generates rollouts with thinking disabled. Even though both policies share the same parameters, their different reasoning modes produce different token distributions. This creates a distillation signal even without PI.

On Qwen3-8B evaluated with thinking disabled, the base model scored 19.3%. Distilling from a thinking-enabled teacher with the correct reference solution raised the student to 33.1%, and removing the reference solution entirely raised it even further, to 44.6%. Meanwhile, a teacher with thinking disabled but with the correct reference solution produced a student at just 19.5%, barely above the base model (Table 2).

The transfer was also visible in the student's outputs. With thinking-enabled teachers, response lengths grew by 2.72 to 5.82 times, approaching the base model's thinking-on lengths. Qwen3 students evaluated with thinking off also often emitted a stray `</think>` token, even though the chat template had already closed the thinking block.

This suggests that OPSD distills a model's thinking mode into its non-thinking mode rather than effectively using privileged information.


### Revisiting my experiments

I initially chose DeepSeek-R1-Distill-Qwen-1.5B to investigate whether OPSD would work without thinking-mode asymmetry and whether it could improve a reasoning model. Looking back, several of the failure points discussed above could explain my results.

First, I used ground-truth answers from DAPO as privileged information, making the setup susceptible to answer leakage and poor transferability. Additionally, since DeepSeek-R1-Distill-Qwen-1.5B is a long-reasoning model, it may be especially vulnerable to the suppression of self-correction tokens. The progressive degradation observed during training, with MATH-500 accuracy dropping from 83.2% at step 100 to 79.6% at step 300, is also consistent with the failure points above.

Finally, recent research supports my suspicions about thinking-mode asymmetry. Without it, my OPSD setup lacked what research suggests is the main source of improvement.

While my experiments cannot isolate the contribution of each failure mechanism, the results are consistent with these findings. On the other hand, OPD improved mean accuracy by 8.9 percentage points without relying on privileged information or thinking-mode asymmetry, showing the advantage of using an independently trained teacher.




## Why MOPD Succeeds

The key difference between OPSD and standard OPD is where the teacher's advantage comes from. In standard OPD and MOPD, a stronger teacher tackles the same problem with the same information as the student. This makes the training signal less vulnerable to the failures we saw earlier.

[Kaur et al.](https://arxiv.org/abs/2607.05184) isolated the effect of PI by giving the same Qwen3-8B teacher access to a worked solution in one run and withholding it in another. Across three math benchmarks (AIME24, AIME25, and HMMT25), standard OPD raised the Qwen3-1.7B student's average accuracy (avg@16) from 37.2% to 39.2%. Giving the teacher a gold demonstration (a full worked solution) reversed that gain, dropping accuracy to 35.0% (Table 3). Even a stronger teacher became less useful once it could see the answer.

MOPD applies the same principle across domains. It allows labs to train specialist models separately and consolidate them into a single model. The value of MOPD depends on how much of each specialty survives in the general-purpose model.

[Ma et al.](https://arxiv.org/abs/2606.30406) tested this on Qwen3-30B-A3B across math, instruction following, and software engineering. In each domain, the MOPD student closed between 91% and 95% of the gap between the initial SFT checkpoint and the corresponding specialist. The average was 93.7%, compared with 88.2% for joint multi-domain RL (Mix-RL) and 82.4% for off-policy fine-tuning on the specialists' rollouts (Table 2).

The practical advantage for frontier labs is that separate domain tracks can improve the same general-purpose model on their own schedules. [MiniMax reports](https://minimax.io/blog/m4-rl-mopd) that in M4, stronger specialists could replace older versions between rounds, and newly ready domains could join the next round of distillation. Because each track trains independently, a broken sandbox or reward hack in one track no longer holds up all the others. Xiaomi, DeepSeek, and Moonshot AI also used MOPD in MiMo-V2-Flash, DeepSeek-V4, and Kimi K3, respectively.



## Conclusion

The effectiveness of on-policy distillation largely depends on where the teacher's advantage comes from and whether that advantage can be transferred to the student. While MOPD has demonstrated success in consolidating specialized capabilities, OPSD still faces challenges.

### Can self-distillation be fixed?

Several promising research directions have emerged from the papers discussed above.

**Changing the privileged information.** [Zhu et al.](https://arxiv.org/abs/2605.11182) find that OPSD remains effective when PI represents a shared rule across training examples. [Kaur et al.](https://arxiv.org/abs/2607.05184) show that reducing the amount of PI can partially mitigate reasoning degradation. [Maniparambil et al.](https://arxiv.org/abs/2610.13744) take this further by having the model generate a critique of the student's rollout and using it as PI, which localizes errors better and raises the probability of backtracking tokens like "Wait".

**Improving the optimization objective.** [Shen et al.](https://arxiv.org/abs/2607.02234) introduce a PMI-based distillation target that filters out reference-dependent supervision. [Yang et al.](https://arxiv.org/abs/2604.03128) combine self-distillation with RLVR, allowing verifiable rewards to determine the direction of each update while self-distillation determines its token-level magnitude.

**Preserving independent reasoning.** [Kaur et al.](https://arxiv.org/abs/2607.05184) suggest explicitly accounting for high-entropy forking positions to preserve exploration and self-correction. However, [Li et al.](https://arxiv.org/abs/2609.39118) find that existing entropy-based token selection strategies do not consistently resolve OPSD's failures, leaving this an open research direction.

Ultimately, one of the most important open questions is whether self-distillation can develop genuinely new reasoning capabilities, or whether it can only transfer thinking behaviors the model already has.



[^retro]: in retrospect, i realize i should have used the same model the paper used with thinking mode turned off to isolate the result, but i ran out of compute to go back

[^method]: Methodology details:

    - **Student:** DeepSeek-R1-Distill-Qwen-1.5B ([DeepSeek-AI, 2025](https://arxiv.org/abs/2501.12948)), trained on the full DAPO math set ([Yu et al., 2025](https://arxiv.org/abs/2503.14476)) for 300 steps × 64 rollouts.
    - **Loss and optimizer:** the loss from the one-shot OPD setup of [Fu et al. (2026)](https://arxiv.org/abs/2609.04172) (top-16 reverse KL, lr 1e-6).
    - **OPD teacher:** JustRL-DeepSeek-1.5B.
    - **OPSD teacher:** the frozen initial student, with DAPO answers as PI.
    - **Eval:** MATH-500 ([Hendrycks et al., 2021](https://arxiv.org/abs/2103.03874); [Lightman et al., 2023](https://arxiv.org/abs/2305.20050)) avg@3; AMC23 and AIME25 avg@8.

[^fill]: no 1-sample result was logged at step 300, this value is filled in from the final eval.


## Works Cited

- Adhinarta et al., ["Does self-distillation improve reasoning?"](https://arxiv.org/abs/2610.18613), arXiv:2610.18613 (2026).
- Agarwal et al., ["On-Policy Distillation of Language Models: Learning from Self-Generated Mistakes"](https://arxiv.org/abs/2306.13649), ICLR (2024).
- DeepSeek-AI, ["DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning"](https://arxiv.org/abs/2501.12948), *Nature* 645, 633–638 (2025).
- DeepSeek-AI, ["DeepSeek-V4: Towards Highly Efficient Million-Token Context Intelligence"](https://arxiv.org/abs/2606.19348), arXiv:2606.19348 (2026).
- Fu et al., ["Rethinking On-Policy Distillation of Large Language Models II: One Training Example"](https://arxiv.org/abs/2609.04172), arXiv:2609.04172 (2026).
- Hendrycks et al., ["Measuring Mathematical Problem Solving With the MATH Dataset"](https://arxiv.org/abs/2103.03874), NeurIPS Datasets and Benchmarks Track (2021).
- Kaur et al., ["Rethinking On-Policy Self-Distillation for Thinking Models"](https://arxiv.org/abs/2607.05184), NeurIPS (2026).
- Kimi Team, ["Kimi K3: Open Frontier Intelligence"](https://arxiv.org/abs/2607.24653), arXiv:2607.24653 (2026).
- Li et al., ["Diagnosing On-Policy Self-Distillation for Reasoning Language Models"](https://arxiv.org/abs/2609.39118), arXiv:2609.39118 (2026).
- Lightman et al., ["Let's Verify Step by Step"](https://arxiv.org/abs/2305.20050), arXiv:2305.20050 (2023). Source of the MATH-500 subset.
- Lu and Thinking Machines Lab, ["On-Policy Distillation"](https://thinkingmachines.ai/blog/on-policy-distillation/), *Thinking Machines Lab: Connectionism* (2025).
- Ma et al., ["MOPD: Multi-Teacher On-Policy Distillation for Capability Integration in LLM Post-Training"](https://arxiv.org/abs/2606.30406), arXiv:2606.30406 (2026).
- Maniparambil et al., ["A Privileged Teacher That Only Scores Cannot Search: Critique-Conditioned On-Policy Self-Distillation for Reasoning"](https://arxiv.org/abs/2610.13744), arXiv:2610.13744 (2026).
- MiniMax, ["Behind MiniMax M4's RL and MOPD: Simple but Effective Algorithms at 3T Scale"](https://minimax.io/blog/m4-rl-mopd), MiniMax Research blog (Dec. 16, 2026).
- Qwen Team, ["Qwen3 Technical Report"](https://arxiv.org/abs/2505.09388), arXiv:2505.09388 (2025).
- Shao et al., ["DeepSeekMath: Pushing the Limits of Mathematical Reasoning in Open Language Models"](https://arxiv.org/abs/2402.03300), arXiv:2402.03300 (2024). Introduces GRPO.
- Shen et al., ["Purified OPSD: On-Policy Self-Distillation Without Losing How to Think"](https://arxiv.org/abs/2607.02234), arXiv:2607.02234 (2026).
- Xiaomi LLM-Core Team, ["MiMo-V2-Flash Technical Report"](https://arxiv.org/abs/2601.02780), arXiv:2601.02780 (2026).
- Yang et al., ["Self-Distilled RLVR"](https://arxiv.org/abs/2604.03128), arXiv:2604.03128 (2026).
- Yu et al., ["DAPO: An Open-Source LLM Reinforcement Learning System at Scale"](https://arxiv.org/abs/2503.14476), arXiv:2503.14476 (2025).
- Zhao et al., ["Self-Distilled Reasoner: On-Policy Self-Distillation for Large Language Models"](https://arxiv.org/abs/2601.18734), ICML (2026).
- Zhu et al., ["The Many Faces of On-Policy Distillation: Pitfalls, Mechanisms, and Fixes"](https://arxiv.org/abs/2605.11182), arXiv:2605.11182 (2026).
