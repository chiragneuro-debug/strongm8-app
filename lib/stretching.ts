// Static stretching guide, from the "Static Stretching" tab of the program sheets.
export const STRETCH_RULES = [
  "Perform only AFTER Resistance Training or Cardio and not before.",
  "Get into a position that facilitates relaxation.",
  "Move to the point in the range of motion where you experience a sensation of mild discomfort.",
  "Hold stretches for 15 to 30 seconds.",
  "Repeat unilateral stretches on both sides."
];

export const STRETCH_PRECAUTIONS = [
  "Decrease stretch intensity if you experience pain, radiating symptoms, or loss of sensation.",
  "Use caution when stretching a hypermobile joint.",
  "Avoid combination movements that involve the spine (e.g., extension and lateral flexion).",
  "Stabilizing muscles should be active to protect other joints and prevent unwanted movements."
];

export const STRETCHES: { area: string; stretches: { name: string; steps: string[]; images: string[] }[] }[] = [
  {
    "area": "Neck",
    "stretches": [
      {
        "name": "Neck rotation",
        "images": ["/stretching/neck-rotation-1.jpg", "/stretching/neck-rotation-2.jpg"],
        "steps": [
          "Stand or sit with the head and neck upright.",
          "Turn the head to the right using a submaximal concentric muscle action.",
          "Turn the head to the left using a submaximal concentric muscle action."
        ]
      },
      {
        "name": "Neck flexion and extension",
        "images": ["/stretching/neck-flexion-and-extension-1.jpg", "/stretching/neck-flexion-and-extension-2.jpg"],
        "steps": [
          "Standing or sitting with head and neck upright, flex the neck by tucking the chin toward the chest.",
          "If the chin touches the chest, try to touch the chin lower on the chest.",
          "Extend the neck by trying to come as close as possible to touching the head to the back."
        ]
      }
    ]
  },
  {
    "area": "Shoulders & Chest",
    "stretches": [
      {
        "name": "Straight Arms Behind Back",
        "images": ["/stretching/straight-arms-behind-back.jpg"],
        "steps": [
          "Standing, place both arms behind the back.",
          "Interlock fingers with palms facing each other.",
          "Straighten the elbows fully.",
          "Slowly raise the arms, keeping the elbow straight.",
          "Keep head upright and neck relaxed."
        ]
      },
      {
        "name": "Seated Lean Back",
        "images": ["/stretching/seated-lean-back.jpg"],
        "steps": [
          "Sitting with the legs straight and arms extended, place palms on the floor about 12 inches (30 cm) behind the hips.",
          "Point the fingers away from the body (backward).",
          "Slide the hands backward and lean backward."
        ]
      }
    ]
  },
  {
    "area": "Posterior of Upper Arm",
    "stretches": [
      {
        "name": "Behind Neck Stretch",
        "images": ["/stretching/behind-neck-stretch.jpg"],
        "steps": [
          "Standing or sitting, abduct the right shoulder and flex the elbow.",
          "Reach the right hand down toward the left scapula.",
          "Grasp the right elbow with the left hand.",
          "Pull the elbow behind the head with the left hand to increase shoulder abduction."
        ]
      }
    ]
  },
  {
    "area": "Upper Back",
    "stretches": [
      {
        "name": "Cross arm in front of chest",
        "images": ["/stretching/cross-arm-in-front-of-chest.jpg"],
        "steps": [
          "Stand or sit with the left elbow slightly flexed (15°-30°) and the arm across the body (i.e., shoulder in horizontal adduction).",
          "Grasp the upper arm just above the elbow, placing the right hand on the posterior side of the upper arm.",
          "Pull the left arm across the chest (toward the right) with the right hand."
        ]
      },
      {
        "name": "Arm straight up above head",
        "images": ["/stretching/arm-straight-up-above-head.jpg"],
        "steps": [
          "Stand with the arms in front of the torso, fingers interlocked with palms facing out.",
          "Slowly straighten the arms above the head with the palms up.",
          "Continue to reach upward with the hands and arms.",
          "While continuing to reach upward, slowly reach slightly backward."
        ]
      }
    ]
  },
  {
    "area": "Lower back",
    "stretches": [
      {
        "name": "Spinal twist",
        "images": ["/stretching/spinal-twist.jpg"],
        "steps": [
          "Sitting with the legs straight and the upper body nearly vertical, place the right foot to the left side of the left knee.",
          "Place the back of the left elbow on the right side of the right knee, which is now bent.",
          "Place the right palm on the floor 12 to 16 inches (30-40 cm) behind the hips.",
          "Push the right knee to the left with the left elbow while turning the shoulders and head to the right as far as possible. Try to look behind the back."
        ]
      },
      {
        "name": "Semi leg straddle",
        "images": ["/stretching/semi-leg-straddle.jpg"],
        "steps": [
          "Sit with knees flexed 30° to 50°; let the legs totally relax.",
          "Point the knees outward; the sides of the knees may or may not touch the floor.",
          "Lean forward from the waist and reach forward with extended arms."
        ]
      }
    ]
  },
  {
    "area": "Hips",
    "stretches": [
      {
        "name": "Forward Lunge",
        "images": ["/stretching/forward-lunge.jpg"],
        "steps": [
          "Standing, take a long step forward with the right leg and flex the right knee until it is directly over the right foot (as in the free weight lunge exercise).",
          "Keep the right foot flat on the floor.",
          "Keep the back leg straight.",
          "Keep the back foot pointed in the same direction as the front foot; it is not necessary to have the heel on the floor.",
          "Keep the torso upright and rest the hands on the hips or the front leg.",
          "Slowly lower the hips forward and downward."
        ]
      },
      {
        "name": "Supine Knee Flex",
        "images": ["/stretching/supine-knee-flex.jpg"],
        "steps": [
          "Lie on the back with legs straight.",
          "Flex the right knee and hip, bringing the thigh toward the chest.",
          "Place both hands behind the thigh and continue to pull the thigh toward the chest."
        ]
      }
    ]
  },
  {
    "area": "Torso",
    "stretches": [
      {
        "name": "Side bend with straight arms",
        "images": ["/stretching/side-bend-with-straight-arms.jpg"],
        "steps": [
          "Stand with feet shoulder-width apart.",
          "Interlace the fingers with the palms away from the torso and facing outward.",
          "Reach upward with straight arms.",
          "Keeping the arms straight, lean from the waist to the left side. Do not bend the knees."
        ]
      },
      {
        "name": "Side bend with bent arm",
        "images": ["/stretching/side-bend-with-bent-arm.jpg"],
        "steps": [
          "Stand with feet shoulder-width apart.",
          "Flex the right elbow and raise the elbow above the head.",
          "Reach the right hand down toward the left shoulder.",
          "Grasp the right elbow with the left hand.",
          "Pull the elbow behind the head.",
          "Keeping the arm bent, lean from the waist to the left side.",
          "Do not bend the knees."
        ]
      }
    ]
  },
  {
    "area": "Anterior thigh & Hip flexor",
    "stretches": [
      {
        "name": "Side quadriceps stretch",
        "images": ["/stretching/side-quadriceps-stretch.jpg"],
        "steps": [
          "Lie on the left side with both legs straight.",
          "Place the left forearm flat on the floor and the upper arm perpendicular to the floor.",
          "Place the left forearm at a 45° angle to the torso.",
          "Flex the right leg (knee), with the heel of the right foot moving toward the buttocks.",
          "Grasp the front of the ankle with the right hand and pull toward the buttocks."
        ]
      }
    ]
  },
  {
    "area": "Posterior Thigh",
    "stretches": [
      {
        "name": "Sitting Toe Touch",
        "images": ["/stretching/sitting-toe-touch.jpg"],
        "steps": [
          "Sit with the upper body nearly vertical and legs straight.",
          "Lean forward using hip flexion and grasp the toes with each hand. Slightly pull the toes toward the upper body and pull the chest toward the legs. If you have limited flexibility, try to grasp the ankles."
        ]
      },
      {
        "name": "Semistraddle",
        "images": ["/stretching/semistraddle.jpg"],
        "steps": [
          "Sit with the upper body nearly vertical and legs straight.",
          "Place the sole of the right foot on the inner side of the left knee. The outer side of the right leg should be resting on the floor.",
          "Lean forward using hip flexion and grasp the toes of the left foot with the left hand. Slightly pull the toes toward the upper body as the chest is also pulled toward the left leg."
        ]
      }
    ]
  },
  {
    "area": "Groin",
    "stretches": [
      {
        "name": "Straddle",
        "images": ["/stretching/straddle.jpg"],
        "steps": [
          "Sit with the upper body nearly vertical and legs straight. Abduct the hips, spreading the legs as far as possible.",
          "With both hands, grasp the toes of the left foot and pull on the toes slightly while pulling the chest toward the left leg.",
          "Repeat toward the center by grasping the right toes with the right hand and the left toes with the left hand. Pull the torso forward and toward the ground."
        ]
      },
      {
        "name": "Butterfly",
        "images": ["/stretching/butterfly.jpg"],
        "steps": [
          "Sitting with the upper body nearly vertical and legs straight, flex both knees, bringing the soles of the feet together.",
          "Pull the feet toward the body.",
          "Place the hands on the feet and the elbows on the legs.",
          "Pull the torso slightly forward as the elbows push down, causing hip abduction."
        ]
      }
    ]
  },
  {
    "area": "Calf",
    "stretches": [
      {
        "name": "Wall Stretch",
        "images": ["/stretching/wall-stretch.jpg"],
        "steps": [
          "Stand facing the wall with feet shoulder-width apart and toes approximately 2 feet (0.6 m) from the wall.",
          "Lean forward, placing the hands on the wall.",
          "Step back approximately 2 feet (0.6 m) with the stretch leg while flexing the opposite knee.",
          "Extend the knee of the stretch leg and lower the heel to the floor to apply the stretch."
        ]
      },
      {
        "name": "Step Stretch",
        "images": ["/stretching/step-stretch.jpg"],
        "steps": [
          "Place the ball of one foot on the edge of a step or board 3 to 4 inches (8-10 cm) high, with the other foot flat on the step.",
          "With straight legs, lower the heel of the foot on the edge of the step as far as possible.",
          "Repeat with the other leg."
        ]
      }
    ]
  }
];
