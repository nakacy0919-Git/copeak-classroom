import {
  requireUser,
  getClient
} from './supabase.js';

import {
  showConfirmModal,
  showInfoModal,
  showFormModal
} from './ui.js';


const $ =
  selector =>
    document.querySelector(selector);


let ctx = null;
let classes = [];
let activeClass = null;

let classPickerGrade =
  null;


// ==========================================
// STRUCTURED CLASS METADATA
// ==========================================

function classMetadata(
  item
) {

  const name =
    String(
      item?.name ||
      ''
    );


  const nameMatch =
    name.match(
      /([123])年\s*([0-9]{1,2})組/
    );


  const storedGrade =
    Number(
      item?.grade_level
    );


  const storedNumber =
    Number(
      item?.class_number
    );


  const grade =
    Number.isInteger(
      storedGrade
    ) &&
    storedGrade >= 1 &&
    storedGrade <= 3

      ? storedGrade

      : (
          nameMatch
            ? Number(
                nameMatch[1]
              )
            : null
        );


  const number =
    Number.isInteger(
      storedNumber
    ) &&
    storedNumber >= 1

      ? storedNumber

      : (
          nameMatch
            ? Number(
                nameMatch[2]
              )
            : null
        );


  let type =
    String(
      item?.class_type ||
      ''
    );


  if (
    ![
      'regular',
      'english_course',
      'tutor',
      'other'
    ].includes(type)
  ) {

    if (
      /english/i.test(
        name
      )
    ) {

      type =
        'english_course';

    } else if (
      /tutor/i.test(
        name
      )
    ) {

      type =
        'tutor';

    } else if (
      grade &&
      number
    ) {

      type =
        'regular';

    } else {

      type =
        'other';
    }
  }


  return {
    grade,
    number,
    type
  };
}


function classGradeKey(
  item
) {

  const meta =
    classMetadata(
      item
    );


  return meta.grade
    ? String(
        meta.grade
      )
    : 'other';
}


function classTypeOrder(
  type
) {

  return {
    regular: 1,
    english_course: 2,
    tutor: 3,
    other: 4
  }[type] || 9;
}


function compareClasses(
  a,
  b
) {

  const aMeta =
    classMetadata(a);

  const bMeta =
    classMetadata(b);


  const aGrade =
    aMeta.grade ??
    99;

  const bGrade =
    bMeta.grade ??
    99;


  if (
    aGrade !==
    bGrade
  ) {

    return (
      aGrade -
      bGrade
    );
  }


  const aNumber =
    aMeta.number ??
    999;

  const bNumber =
    bMeta.number ??
    999;


  if (
    aNumber !==
    bNumber
  ) {

    return (
      aNumber -
      bNumber
    );
  }


  const typeDifference =
    classTypeOrder(
      aMeta.type
    ) -
    classTypeOrder(
      bMeta.type
    );


  if (
    typeDifference !== 0
  ) {

    return typeDifference;
  }


  return String(
    a.name ||
    ''
  ).localeCompare(
    String(
      b.name ||
      ''
    ),
    'ja'
  );
}


function classPickerLabel(
  item
) {

  const meta =
    classMetadata(
      item
    );


  if (
    meta.grade &&
    meta.number
  ) {

    if (
      meta.type ===
      'english_course'
    ) {

      return `${meta.number}組 · English`;
    }


    return `${meta.number}組`;
  }


  return (
    item?.name ||
    'Class'
  );
}


function gradeTabLabel(
  key
) {

  return key ===
    'other'

      ? 'その他'

      : `${key}年`;
}



// ==========================================
// UTIL
// ==========================================

function esc(value = '') {

  return String(value).replace(
    /[&<>'"]/g,
    char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    })[char]
  );
}


function requestedClassId() {

  return (
    new URLSearchParams(
      location.search
    ).get('class')
    ||
    localStorage.getItem(
      'copeak_teacher_class_id'
    )
  );
}


function moveToClass(classId, page = null) {

  // Never navigate to a class outside the signed-in teacher's accessible list.
  if (!classes.some(item => item.id === classId)) {
    return;
  }

  localStorage.setItem(
    'copeak_teacher_class_id',
    classId
  );

  const url =
    new URL(location.href);

  url.searchParams.set(
    'class',
    classId
  );

  if (page) {
    url.searchParams.set('page', page);
  }

  location.href =
    url.toString();
}


async function showClassManagerError(
  title,
  error
) {

  console.error(
    '[Class Manager]',
    error
  );

  await showInfoModal({
    badge: 'Error',
    badgeType: 'danger',
    title,
    message:
      error?.message ||
      String(error)
  });
}


// ==========================================
// LOAD CLASSES
// ==========================================

async function loadClasses() {

  const {
    data,
    error
  } =
    await getClient(
      'teacher'
    )
      .from(
        'classes'
      )
      .select(
        '*'
      );


  if (error) {
    throw error;
  }


  classes =
    (
      data ||
      []
    )
      .slice()
      .sort(
        compareClasses
      );


  if (!classes.length) {
    return;
  }


  const preferred =
    requestedClassId();


  activeClass =
    classes.find(
      item =>
        item.id ===
        preferred
    )
    ||
    classes[0];


  classPickerGrade =
    classGradeKey(
      activeClass
    );


  localStorage.setItem(
    'copeak_teacher_class_id',
    activeClass.id
  );
}

// ==========================================
// CREATE CLASS
// ==========================================

async function createNewClass() {

  const values =
    await showFormModal({

      badge:
        'New Class',

      badgeType:
        'info',

      title:
        '新しいクラスを作成',

      confirmText:
        'Create Class',

      cancelText:
        'Cancel',

      fields: [

        {
          name:
            'gradeLevel',

          label:
            '学年',

          type:
            'select',

          value:
            '1',

          options: [
            {
              value: '1',
              label: '1年'
            },
            {
              value: '2',
              label: '2年'
            },
            {
              value: '3',
              label: '3年'
            },
            {
              value: 'other',
              label: 'その他'
            }
          ],

          required:
            true
        },

        {
          name:
            'classNumber',

          label:
            '組',

          type:
            'number',

          min:
            1,

          max:
            99,

          placeholder:
            '例：12'
        },

        {
          name:
            'classType',

          label:
            'クラスの種類',

          type:
            'select',

          value:
            'regular',

          options: [
            {
              value: 'regular',
              label: '通常クラス'
            },
            {
              value: 'english_course',
              label: 'English Course'
            },
            {
              value: 'tutor',
              label: 'Tutor'
            },
            {
              value: 'other',
              label: 'その他'
            }
          ],

          required:
            true
        },

        {
          name:
            'className',

          label:
            '表示名（任意）',

          placeholder:
            '通常クラスなら空欄でOK'
        },

        {
          name:
            'academicYear',

          label:
            'Academic Year',

          type:
            'number',

          min:
            2000,

          max:
            2100,

          value:
            String(
              new Date()
                .getFullYear()
            ),

          required:
            true
        }

      ]
    });


  if (!values) {
    return;
  }


  const academicYear =
    Number(
      values.academicYear
    );


  if (
    !Number.isInteger(
      academicYear
    ) ||
    academicYear < 2000 ||
    academicYear > 2100
  ) {

    await showInfoModal({

      badge:
        'Check',

      badgeType:
        'danger',

      title:
        '年度を確認してください',

      message:
        'Academic Yearは4桁の西暦で入力してください。'

    });

    return;
  }


  const gradeLevel =
    values.gradeLevel ===
      'other'

      ? null

      : Number(
          values.gradeLevel
        );


  const classNumber =
    values.classNumber

      ? Number(
          values.classNumber
        )

      : null;


  const classType =
    values.classType;


  if (
    classNumber !== null &&
    (
      !Number.isInteger(
        classNumber
      ) ||
      classNumber < 1 ||
      classNumber > 99
    )
  ) {

    await showInfoModal({

      badge:
        'Check',

      badgeType:
        'danger',

      title:
        '組を確認してください',

      message:
        '組は1〜99の数字で入力してください。'

    });

    return;
  }


  if (
    [
      'regular',
      'english_course'
    ].includes(
      classType
    ) &&
    (
      !gradeLevel ||
      !classNumber
    )
  ) {

    await showInfoModal({

      badge:
        'Check',

      badgeType:
        'danger',

      title:
        '学年と組を入力してください',

      message:
        '通常クラスとEnglish Courseでは、学年と組が必要です。'

    });

    return;
  }


  let className =
    values.className
      .trim();


  if (
    !className &&
    gradeLevel &&
    classNumber
  ) {

    className =
      `${gradeLevel}年${classNumber}組`;


    if (
      classType ===
      'english_course'
    ) {

      className +=
        ' English Course';
    }
  }


  if (
    !className &&
    classType ===
      'tutor'
  ) {

    className =
      gradeLevel
        ? `${gradeLevel}年 Tutor Room`
        : 'Tutor Room';
  }


  if (!className) {

    await showInfoModal({

      badge:
        'Check',

      badgeType:
        'danger',

      title:
        '表示名を入力してください',

      message:
        '「その他」のクラスでは表示名を入力してください。'

    });

    return;
  }


  const {
    data,
    error
  } =
    await getClient(
      'teacher'
    )
      .rpc(
        'create_teacher_class_structured',
        {

          p_name:
            className,

          p_academic_year:
            academicYear,

          p_grade_level:
            gradeLevel,

          p_class_number:
            classNumber,

          p_class_type:
            classType

        }
      );


  if (error) {
    throw error;
  }


  if (!data) {

    throw new Error(
      'クラスを作成できませんでした。'
    );
  }


  await loadClasses();
  moveToClass(data);
}

// ==========================================
// LOAD TEACHERS
// ==========================================

async function loadClassTeachers() {

  if (!activeClass) {
    return;
  }


  const {
    data,
    error
  } =
    await getClient(
  'teacher'
)
      .rpc(
        'get_class_teachers',
        {
          p_class_id:
            activeClass.id
        }
      );


  if (error) {
    throw error;
  }


  renderTeacherList(
    data || []
  );
}


// ==========================================
// RENDER TEACHER LIST
// ==========================================

function renderTeacherList(rows) {

  const body =
    $('#classTeacherList');


  if (!body) {
    return;
  }


  const isOwner =
    activeClass.teacher_id ===
    ctx.user.id;


  body.innerHTML =
    rows
      .map(
        teacher => `
          <div class="class-teacher-row">

            <div>

              <strong>
                ${esc(
                  teacher.display_name
                )}
              </strong>

              <div class="tiny muted">
                ${esc(
                  teacher.email || ''
                )}
              </div>

            </div>


            <div class="class-teacher-actions">

              <span class="${
                teacher.is_owner
                  ? 'teacher-owner-badge'
                  : 'teacher-shared-badge'
              }">

                ${
                  teacher.is_owner
                    ? 'Owner'
                    : 'Co-Teacher'
                }

              </span>

              ${
                isOwner &&
                !teacher.is_owner

                  ? `
                    <button
                      class="btn btn-sm btn-danger"
                      data-remove-teacher="${teacher.teacher_id}">

                      Remove

                    </button>
                  `

                  : ''
              }

            </div>

          </div>
        `
      )
      .join('');


  body
    .querySelectorAll(
      '[data-remove-teacher]'
    )
    .forEach(
      button => {

        button.onclick =
          async () => {

            try {

              await removeTeacher(
                button.dataset
                  .removeTeacher
              );

            } catch (error) {

              await showClassManagerError(
                '教員を削除できませんでした',
                error
              );
            }
          };
      }
    );
}


// ==========================================
// ADD TEACHER
// ==========================================

async function addTeacher() {

  if (
    activeClass.teacher_id !==
    ctx.user.id
  ) {

    await showInfoModal({
      badge: 'Owner Only',
      badgeType: 'danger',
      title: 'Ownerのみ操作できます',
      message:
        '共同担当教員を追加できるのはClass Ownerだけです。'
    });

    return;
  }


  const email =
    $('#shareTeacherEmail')
      .value
      .replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .trim();


  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {

    await showInfoModal({
      badge: 'Check',
      badgeType: 'danger',
      title: '正しいメールアドレスを入力してください',
      message:
        '追加する先生の登録済みメールアドレスを入力してください。'
    });

    return;
  }


  const button =
    $('#addSharedTeacher');


  button.disabled =
    true;


  try {

    const {
      error
    } =
      await getClient(
  'teacher'
)
        .rpc(
          'add_class_teacher_by_email',
          {
            p_class_id:
              activeClass.id,

            p_email:
              email
          }
        );


    if (error) {
      if (error.message === 'Teacher account not found.') {
        throw new Error('このメールアドレスの教師アカウントが見つかりません。相手の先生にCopeak Classroomの教師アカウントを作成・承認してもらい、ログイン時と同じメールアドレスを入力してください。生徒アカウントは追加できません。');
      }
      if (error.message === 'This teacher is already the class owner.') {
        throw new Error('この先生はすでにクラスの主担当です。共同担当として追加する必要はありません。');
      }
      throw error;
    }


    $('#shareTeacherEmail')
      .value = '';


    await loadClassTeachers();


    await showInfoModal({
      badge: 'Added',
      badgeType: 'info',
      title: '共同担当教員を追加しました',
      message:
        `${email} をこのクラスのCo-Teacherに追加しました。`
    });


  } finally {

    button.disabled =
      false;
  }
}


async function bulkAddTeachers() {
  const button=$('#bulkAddTeachers');
  if(button.disabled)return;
  const ids=Array.from(document.querySelectorAll('#bulkTeacherClasses input:checked'),x=>x.value);
  const emails=[...new Set($('#bulkTeacherEmails').value.replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).split(/[\s,;、]+/).map(x=>x.trim().toLowerCase()).filter(Boolean))];
  if(!ids.length||!emails.length||emails.some(x=>!/^\S+@[^\s@]+\.[^\s@]+$/.test(x)))throw Error('対象クラスと正しいメールアドレスを入力してください。');
  const selected=classes.filter(c=>ids.includes(c.id)&&c.teacher_id===ctx.user.id);
  if(selected.length!==ids.length)throw Error('主担当のクラスのみ選択できます。');
  button.disabled=true;
  try {
    const ok=await showConfirmModal({title:'共同担当者を一括登録しますか？',message:selected.map(c=>classPickerLabel(c)+'（'+c.class_code+'）').join('、')+'\n'+emails.join('、')+'\n対象の先生は名簿・課題・成績を閲覧・管理できます。',confirmText:'一括登録',cancelText:'キャンセル'});
    if(!ok)return;
    const {data,error}=await getClient('teacher').rpc('add_class_teachers_bulk',{p_class_ids:ids,p_emails:emails});
    if(error)throw error;
    $('#bulkTeacherEmails').value='';
    await loadClassTeachers();
    await showInfoModal({title:'共同担当者の一括登録が完了しました',message:'新規登録 '+data+'件。既に登録済みの組み合わせは重複登録しません。'});
  } finally {button.disabled=false;}
}

// ==========================================
// REMOVE TEACHER
// ==========================================

async function removeTeacher(
  teacherId
) {

  const ok =
    await showConfirmModal({
      badge: 'Remove Teacher',
      badgeType: 'danger',
      title: '共同担当教員を外しますか？',
      message:
        'この先生は、このクラスのRoster・Assignments・Gradebookへアクセスできなくなります。',
      confirmText: 'Remove',
      cancelText: 'Cancel',
      confirmVariant: 'danger'
    });


  if (!ok) {
    return;
  }


  const {
    error
  } =
    await getClient(
  'teacher'
)
      .rpc(
        'remove_class_teacher',
        {
          p_class_id:
            activeClass.id,

          p_teacher_id:
            teacherId
        }
      );


  if (error) {
    throw error;
  }


  await loadClassTeachers();


  await showInfoModal({
    badge: 'Removed',
    badgeType: 'info',
    title: '共同担当教員を外しました',
    message:
      'このクラスへの共同担当アクセスを解除しました。'
  });
}


// ==========================================
// CLASS PICKER
// ==========================================

function renderClassPicker() {

  const tabs =
    $('#teacherClassGradeTabs');

  const grid =
    $('#teacherClassGrid');

  const button =
    $('#teacherClassPickerButton');


  if (
    !tabs ||
    !grid ||
    !button ||
    !activeClass
  ) {
    return;
  }


  const gradeKeys =
    [
      '1',
      '2',
      '3',
      'other'
    ];


  if (
    !gradeKeys.includes(
      classPickerGrade
    )
  ) {

    classPickerGrade =
      classGradeKey(
        activeClass
      );
  }





  button.innerHTML = `
    <span class="class-picker-current">

      <strong>
        ${esc(activeClass.name)}
      </strong>
      <small class="class-grid-secondary">
        ${activeClass.teacher_id === ctx.user.id ? '主担当' : '共同担当（Co-teacher）'}
        · ${esc(activeClass.class_code)}
      </small>

    </span>

    <span class="class-picker-caret">
      ▾
    </span>
  `;


  tabs.innerHTML =
    gradeKeys
      .map(
        key => {

          const count =
            classes.filter(
              item =>
                classGradeKey(
                  item
                ) === key
            ).length;


          return `
            <button
              type="button"
              class="
                class-grade-tab
                ${
                  key === classPickerGrade
                    ? 'active'
                    : ''
                }
              "
              data-class-grade="${key}"
              ${count === 0 ? 'disabled' : ''}>

              ${gradeTabLabel(key)}

              <span>
                ${count}
              </span>

            </button>
          `;
        }
      )
      .join('');


  const visibleClasses =
    classes
      .filter(
        item =>
          classGradeKey(
            item
          ) ===
          classPickerGrade
      )
      .slice()
      .sort(
        compareClasses
      );


  if (!visibleClasses.length) {

    grid.innerHTML =
      '<div class="small muted">この学年のクラスはありません。</div>';

    return;
  }


  grid.innerHTML =
    visibleClasses
      .map(
        item => {




          const active =
            item.id ===
            activeClass.id;


          return `
            <button
              type="button"
              class="
                class-grid-item
                ${active ? 'active' : ''}
              "
              data-class-id="${item.id}"
              title="${esc(item.name)}">

              <span class="class-grid-name">
                ${esc(
                  classPickerLabel(
                    item
                  )
                )}
              </span>

              <small class="class-grid-secondary">
                ${item.teacher_id === ctx.user.id ? '主担当' : '共同担当'}
                · ${esc(item.class_code)}
              </small>

              ${
                visibleClasses.some(other =>
                  other.id !== item.id &&
                  classPickerLabel(other) === classPickerLabel(item)
                )
                  ? `<small class="class-grid-secondary">識別: ${esc(String(item.class_code || item.id).slice(-4))}</small>`
                  : ''
              }

            </button>
          `;
        }
      )
      .join('');
}


function setClassPickerOpen(
  open
) {

  const panel =
    $('#teacherClassPickerPanel');

  const button =
    $('#teacherClassPickerButton');


  if (
    !panel ||
    !button
  ) {
    return;
  }


  panel.classList.toggle(
    'hidden',
    !open
  );


  button.classList.toggle(
    'open',
    open
  );


  button.setAttribute(
    'aria-expanded',
    open
      ? 'true'
      : 'false'
  );
}

// Delete only an empty class owned by the signed-in teacher. The database
// also rejects dependent records, including those added after confirmation.
async function deleteOwnedClass() {
  const item=activeClass;
  if(!item || item.teacher_id!==ctx.user.id || ctx.demo)return;
  const sb=getClient('teacher');
  const button=$('#deleteClassButton');
  button.disabled=true;
  try {
    const checks=await Promise.all(['class_roster','class_members','assignments','assignment_classes','picspeak_assignments'].map(table=>sb.from(table).select('class_id',{count:'exact',head:true}).eq('class_id',item.id)));
    if(checks.some(x=>x.error||x.count==null))throw Error('名簿・課題の状態を確認できません。');
    if(checks.some((x,i)=>i!==3&&x.count>0))throw Error('名簿・所属生徒・このクラスで作成した課題があるため削除できません。');
    const ok=await showConfirmModal({badge:'削除確認',badgeType:'danger',title:'空のクラスを削除しますか？',message:item.name+'（クラスコード: '+item.class_code+'）\n名簿・所属生徒・作成課題なし。共有課題の紐づけ '+checks[3].count+'件のみ解除します。他クラスの課題は残ります。削除後は元に戻せません。',confirmText:'削除する',cancelText:'キャンセル',confirmVariant:'danger'});
    if(!ok)return;
    const {data,error}=await sb.from('classes').delete().eq('id',item.id).eq('teacher_id',ctx.user.id).select('id').single();
    if(error)throw error;
    if(data?.id!==item.id)throw Error('削除を確認できませんでした。');
    localStorage.removeItem('copeak_teacher_class_id');
    const url=new URL(location.href);url.searchParams.delete('class');location.href=url.toString();
  }catch(error){await showClassManagerError('クラスを削除できませんでした',error);}
  finally{button.disabled=false;}
}

// ==========================================
// BUILD UI
// ==========================================

function buildClassManager() {

  const main =
    $('#mainApp');


  if (
    !main ||
    !activeClass ||
    $('#classManagerBar')
  ) {
    return;
  }


  const isOwner =
    activeClass.teacher_id ===
    ctx.user.id;


  const section =
    document.createElement(
      'section'
    );


  section.id =
    'classManagerBar';


  section.className =
    'paper class-manager';


  // Keep class selection visible on Student Management and Gradebook too.
  // Shared classes remain accessible regardless of the active workspace tab.

  section.innerHTML = `

    <div class="class-manager-main">

      <div class="class-selector-area">

        <div class="eyebrow">
          My Classes
        </div>


        <button
          id="teacherClassPickerButton"
          type="button"
          class="class-picker-button"
          aria-expanded="false">

          ${esc(activeClass.name)}

          <span class="class-picker-caret">
            ▾
          </span>

        </button>


        <div
          id="teacherClassPickerPanel"
          class="class-picker-panel hidden">

          <div
            id="teacherClassGradeTabs"
            class="class-grade-tabs">
          </div>


          <div
            id="teacherClassGrid"
            class="class-grid">
          </div>

        </div>

      </div>


      <details class="studio-class-menu"><summary class="btn btn-light">⚙ クラス管理</summary><div class="class-manager-actions">
        ${isOwner ? `<button type="button" id="deleteClassButton" class="btn btn-light" style="color:#b91c1c">クラスを削除</button>` : ''}

        <button
          id="openClassRosterButton"
          type="button"
          class="btn btn-light"
          title="選択中のクラスの生徒番号・氏名・6桁PINを表示">
          生徒ID・PIN
        </button>

        <button
          id="newClassButton"
          class="btn btn-primary">

          ＋ 新しいクラス

        </button>



        <button
          id="teachersButton"
          class="btn btn-light">

          共同担当者

        </button>

      </div></details>

    </div>


    <div id="studioClassSettingsHost"></div>
    <div
      id="classTeacherPanel"
      class="class-teacher-panel hidden">

      <div class="panel-title">

        <div>

          <div class="eyebrow">
            Shared Class
          </div>

          <h3>
            Teachers
          </h3>

        </div>

      </div>


      ${
        isOwner

          ? `
            <div class="class-share-form">

              <input
                id="shareTeacherEmail"
                type="email"
                class="input"
                placeholder="teacher@example.com" autocomplete="email" aria-label="共同担当教員の登録済みメールアドレス">

              <button
                id="addSharedTeacher"
                class="btn btn-primary">

                Add Teacher

              </button>

            </div>
            <p class="small muted">追加できるのはCopeak Classroomに登録・承認済みの教師です。相手の先生のログイン用メールアドレスを入力してください。</p>
            <details style="margin:16px 0;padding:14px;border:1px solid #d6e5de;border-radius:12px">
              <summary style="cursor:pointer;font-weight:700">複数クラスに共同担当者を一括登録</summary>
              <p class="small muted">主担当のクラスのみ選択できます。登録済みの教師メールアドレスを1行ずつ入力してください。</p>
              <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-light" id="bulkTeacherAll">全選択</button><button type="button" class="btn btn-light" id="bulkTeacherNone">全解除</button></div>
              <div id="bulkTeacherClasses" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:8px;max-height:260px;overflow:auto;margin:12px 0">
                ${classes.filter(c=>c.teacher_id===ctx.user.id).map(c=>`<label style="display:flex;align-items:center;gap:7px"><input type="checkbox" value="${esc(c.id)}" ${c.id===activeClass.id?'checked':''}> ${esc(classPickerLabel(c))} <small>${esc(c.class_code)}</small></label>`).join('')}
              </div>
              <label for="bulkTeacherEmails">教師メールアドレス（複数可）</label>
              <textarea class="input" id="bulkTeacherEmails" rows="5" style="display:block;width:100%;min-height:110px;margin:8px 0" placeholder="teacher@example.com"></textarea>
              <button type="button" id="bulkAddTeachers" class="btn btn-primary">選択したクラスに一括登録</button>
            </details>
          `

          : `
            <div class="small muted">
              このクラスは共同担当として参加しています。
              教員の追加・削除はClass Ownerのみ可能です。
            </div>
          `
      }


      <div
        id="classTeacherList"
        class="class-teacher-list">

        Loading...

      </div>

    </div>
  `;


  main.insertBefore(
    section,
    main.firstChild
  );


  const notice = document.querySelector('.studio-class-settings');
  if (notice) $('#studioClassSettingsHost')?.append(notice);
  window.CopeakAssignmentStudio?.mountClassSettings();
  renderClassPicker();
  if($('#deleteClassButton'))$('#deleteClassButton').onclick=deleteOwnedClass;
  if($('#bulkAddTeachers')){
    $('#bulkTeacherAll').onclick=()=>document.querySelectorAll('#bulkTeacherClasses input').forEach(x=>x.checked=true);
    $('#bulkTeacherNone').onclick=()=>document.querySelectorAll('#bulkTeacherClasses input').forEach(x=>x.checked=false);
    $('#bulkAddTeachers').onclick=()=>bulkAddTeachers().catch(e=>showClassManagerError('一括登録できませんでした',e));
  }


  $('#teacherClassPickerButton')
    .onclick =
      () => {

        const panel =
          $('#teacherClassPickerPanel');


        setClassPickerOpen(
          panel.classList.contains(
            'hidden'
          )
        );
      };


  $('#teacherClassGradeTabs')
    .onclick =
      event => {

        event.preventDefault();
        event.stopPropagation();


        const tab =
          event.target.closest(
            '[data-class-grade]'
          );


        if (
          !tab ||
          tab.disabled
        ) {
          return;
        }


        classPickerGrade =
          tab.dataset.classGrade;


        renderClassPicker();


        // 学年切替ではClass Pickerを閉じない。
        // 同じパネル内で続けてクラスを選択できる状態を維持する。
        setClassPickerOpen(
          true
        );
      };


  $('#teacherClassGrid')
    .onclick =
      event => {

        const classButton =
          event.target.closest(
            '[data-class-id]'
          );


        if (!classButton) {
          return;
        }


        moveToClass(
          classButton.dataset.classId
        );
      };


  document.addEventListener(
    'click',
    event => {

      if (
        !section.contains(
          event.target
        )
      ) {

        setClassPickerOpen(
          false
        );
      }
    }
  );


  $('#openClassRosterButton')
    .onclick = () => moveToClass(activeClass.id, 'students');


  $('#newClassButton')
    .onclick =
      async () => {

        try {

          await createNewClass();

        } catch (error) {

          await showClassManagerError(
            'クラスを作成できませんでした',
            error
          );
        }
      };


  $('#teachersButton')
    .onclick =
      async () => {

        const panel =
          $('#classTeacherPanel');


        panel.classList.toggle(
          'hidden'
        );


        if (
          !panel.classList.contains(
            'hidden'
          )
        ) {

          try {

            await loadClassTeachers();

          } catch (error) {

            await showClassManagerError(
              'Teacher一覧を読み込めませんでした',
              error
            );
          }
        }
      };


  if (
    $('#addSharedTeacher')
  ) {

    $('#addSharedTeacher')
      .onclick =
        async () => {

          try {

            await addTeacher();

          } catch (error) {

            await showClassManagerError(
              '共同担当教員を追加できませんでした',
              error
            );
          }
        };
  }
}

// ==========================================
// START
// ==========================================

(async () => {

  ctx =
    await requireUser(
      'teacher'
    );


  if (
    !ctx ||
    ctx.demo
  ) {
    return;
  }


  await loadClasses();


  if (!activeClass) {
    return;
  }


  buildClassManager();

})()
.catch(
  async error => {

    await showClassManagerError(
      'Class Managerを読み込めませんでした',
      error
    );
  }
);